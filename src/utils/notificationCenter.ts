// src/utils/notificationCenter.ts
// One source of truth for the Notifications tab badge.
//  • Counts ONLY alerts addressed to me (never alerts sent to other people, never my own).
//  • Counts Stromers activity: new posts in communities I joined, comments & replies on my posts,
//    and every Stromers push notification I received (see getCommunityActivity).
//  • Counts electricity events from the last 15 minutes.
//  • Opening the Notifications tab clears the badge (and the app-icon badge).
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { supabase } from "../config/supabase";
import { parseStromTimestamp } from "../hooks/useDeviceData";
import { getMyIdentity, isAlertForMe } from "./myIdentity";
import { loadFeed, loadComments, onCommunitiesChanged, Post, PostComment } from "./communities";
import { getMyUserId } from "./chat";
import { getHomeDeviceId } from "./homePower";

export const READ_KEY = "strompulse_read_alerts";
export const DISMISSED_KEY = "strompulse_dismissed_alerts";
const SEEN_AT_KEY = "strompulse_notifications_seen_at";
const ELECTRICITY_WINDOW_MS = 15 * 60 * 1000;
/** Notifications older than this are cleared (2 weeks). */
export const NOTIFICATION_KEEP_DAYS = 14;
const KEEP_MS = NOTIFICATION_KEEP_DAYS * 24 * 3600 * 1000;

const listeners = new Set<() => void>();
export const onNotificationsChanged = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
const emit = () => listeners.forEach((fn) => { try { fn(); } catch {} });

export async function getSeenAt(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(SEEN_AT_KEY);
    if (v) return parseInt(v, 10) || 0;
    // First run on this phone: don't flood the badge with old history
    const start = Date.now() - 24 * 60 * 60 * 1000;
    await AsyncStorage.setItem(SEEN_AT_KEY, String(start));
    return start;
  } catch {
    return 0;
  }
}

/** Call when the user views the Notifications tab → badge goes to 0. */
export async function markNotificationsSeen() {
  try { await AsyncStorage.setItem(SEEN_AT_KEY, String(Date.now())); } catch {}
  Notifications.setBadgeCountAsync(0).catch(() => {});
  emit();
}

/** Call after marking items read/dismissed so the badge updates immediately. */
export const notifyNotificationsChanged = () => emit();

async function computeUnread(devices: any[]): Promise<number> {
  const [seenAt, readRaw, dismissedRaw, me] = await Promise.all([
    getSeenAt(),
    AsyncStorage.getItem(READ_KEY),
    AsyncStorage.getItem(DISMISSED_KEY),
    getMyIdentity(),
  ]);
  const read = new Set<string>(readRaw ? JSON.parse(readRaw) : []);
  const dismissed = new Set<string>(dismissedRaw ? JSON.parse(dismissedRaw) : []);
  let count = 0;

  if (me.userId && me.phoneKey) {
    const { data } = await supabase
      .from("alerts")
      .select("id, user_id, recipient_phones, created_at")
      .gt("created_at", new Date(seenAt).toISOString())
      .order("created_at", { ascending: false })
      .limit(100);
    (data || []).forEach((a: any) => {
      if (isAlertForMe(a, me) && !read.has(a.id) && !dismissed.has(a.id)) count += 1;
    });
  }

  try {
    const activity = await getCommunityActivity();
    activity.forEach((a) => {
      if (new Date(a.createdAt).getTime() > seenAt && !read.has(a.id) && !dismissed.has(a.id)) count += 1;
    });
  } catch {}

  // Electricity events only count for the device covering my pinned home address
  const homeDeviceId = await getHomeDeviceId();
  const now = Date.now();
  (devices || []).filter((d: any) => !!homeDeviceId && d.id === homeDeviceId).forEach((device: any) => {
    if (device.history) {
      Object.keys(device.history).forEach((key) => {
        const d = parseStromTimestamp(key);
        if (!d) return;
        const t = d.getTime();
        const id = `power-restored-${device.id}-${key}`;
        if (now - t < ELECTRICITY_WINDOW_MS && t > seenAt && !read.has(id) && !dismissed.has(id)) count += 1;
      });
    }
    if (!device.isOnline && device.connectionState === "offline") {
      const out = (parseStromTimestamp(device.updated_at) || new Date()).getTime() + 60000;
      const id = `outage-live-${device.id}-${device.updated_at}`;
      if (now - out < ELECTRICITY_WINDOW_MS && out > seenAt && !read.has(id) && !dismissed.has(id)) count += 1;
    }
  });
  return count;
}

/** Live unread count for the tab badge. */
export function useUnreadNotificationCount(devices: any[]) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    let channel: any = null;
    const refresh = () => {
      computeUnread(devices)
        .then((n) => {
          if (!mounted) return;
          setCount(n);
          Notifications.setBadgeCountAsync(n).catch(() => {});
        })
        .catch(() => {});
    };
    refresh();

    getMyIdentity().then((me) => {
      if (!mounted || !me.userId) return;
      channel = supabase
        .channel(`badge-${me.userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "alerts" }, (payload) => {
          if (isAlertForMe(payload.new, me)) refresh();
        })
        .subscribe();
    });

    const off = onNotificationsChanged(refresh);
    const offCommunities = onCommunitiesChanged(refresh);
    const timer = setInterval(refresh, 30000);
    const appSub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    return () => {
      mounted = false;
      off();
      offCommunities();
      clearInterval(timer);
      appSub.remove();
      if (channel) supabase.removeChannel(channel);
    };
  }, [devices]);

  return count;
}

// ---------------------------------------------------------------------------------------------
// Stromers activity (communities) for the Notifications tab
// ---------------------------------------------------------------------------------------------
export type CommunityActivityKind = "post_new" | "post_alert" | "post_comment" | "post_reply" | "post_like" | "community" | "emergency"
  | "post_repost" | "post_save" | "reel_like" | "reel_comment" | "reel_repost" | "reel_save" | "reel_reply" | "news_reply";

export type CommunityActivity = {
  id: string;
  kind: CommunityActivityKind;
  title: string;
  body: string;
  createdAt: string;          // ISO
  postId?: string | null;
  newsId?: string | null;
  reelId?: string | null;
  communityId?: string | null;
  communityName?: string | null;
  actorName?: string | null;
  actorId?: string | null;
  source: "push" | "feed";
};

const PUSH_INBOX_KEY = "strompulse_stromer_push_inbox_v1";
const ACTIVITY_CACHE_KEY = "strompulse_stromer_activity_v1";
const ACTIVITY_TTL_MS = 60 * 1000;          // don't hit the server more than once a minute
const POSTS_WINDOW_MS = 7 * 24 * 3600 * 1000;
const COMMENTS_WINDOW_MS = 14 * 24 * 3600 * 1000;

// Likes, comments, reposts and saves ("activity_…" pushes) come from the server list (strom_activity),
// so their pushes aren't kept a second time.
const isStromerPushType = (type: string, kind?: string) =>
  !type.startsWith("activity_") && kind !== "community_added" && (type.startsWith("post_") || type.startsWith("community") || type.startsWith("stromer") || type === "news_comment");

const kindFromPushType = (type: string): CommunityActivityKind => {
  if (type === "post_alert") return "post_alert";
  if (type === "post_comment") return "post_comment";
  if (type === "post_reply" || type === "comment_reply" || type === "news_comment") return "post_reply";
  if (type === "post_like") return "post_like";
  if (type === "post_new") return "post_new";
  return "community";
};

const userKey = async (base: string) => `${base}:${(await getMyUserId()) || "anon"}`;

/**
 * Saves a Stromers push (new post, comment, reply, like, ⚠️ alert…) so it shows in the Notifications
 * tab even if it was never tapped. Safe to call more than once for the same notification.
 */
export async function recordCommunityPush(n: Notifications.Notification | null | undefined) {
  try {
    const content: any = n?.request?.content;
    const data: any = content?.data || {};
    const type = String(data.type || "");
    if (!isStromerPushType(type, data.kind)) return;
    const id = `push-${n?.request?.identifier || `${type}-${data.postId || ""}-${data.createdAt || ""}`}`;
    const key = await userKey(PUSH_INBOX_KEY);
    const list: CommunityActivity[] = JSON.parse((await AsyncStorage.getItem(key)) || "[]");
    if (list.some((x) => x.id === id)) return;
    const when = data.createdAt || (n?.date ? new Date(n.date).toISOString() : new Date().toISOString());
    list.unshift({
      id,
      kind: kindFromPushType(type),
      title: content?.title || "Stromers",
      body: content?.body || "",
      createdAt: when,
      postId: data.postId || null,
      newsId: data.newsId || null,
      communityId: data.communityId || null,
      communityName: data.communityName || null,
      actorName: data.senderName || data.authorName || null,
      actorId: data.senderId || null,
      source: "push",
    });
    const fresh = list.filter((x) => Date.now() - new Date(x.createdAt).getTime() < KEEP_MS);
    await AsyncStorage.setItem(key, JSON.stringify(fresh.slice(0, 150)));
    activityMemo = null;
    emit();
  } catch {}
}

const postTitle = (p: Post) => ((p.title || "").length > 60 ? `${p.title.slice(0, 60)}…` : p.title);

/** Builds activity straight from the server, so nothing is missed when a push didn't arrive. */
async function activityFromServer(): Promise<CommunityActivity[]> {
  const me = await getMyUserId();
  if (!me) return [];
  const now = Date.now();
  const out: CommunityActivity[] = [];

  // (Emergency news is no longer listed here: it only ever brought frightening stories.)

  // 1) New posts in communities I follow (not mine)
  const feed = await loadFeed({ mode: "joined", sort: "new", limit: 30 });
  feed.forEach((p) => {
    if (p.is_mine || p.author_id === me) return;
    if (now - new Date(p.created_at).getTime() > POSTS_WINDOW_MS) return;
    const alert = p.tag === "alert";
    out.push({
      id: `stromer-post-${p.id}`,
      kind: alert ? "post_alert" : "post_new",
      title: alert ? `⚠️ Alert in ${p.community_name}` : `New post in ${p.community_name}`,
      body: `${p.author_name}: ${postTitle(p)}`,
      createdAt: p.created_at,
      postId: p.id,
      communityId: p.community_id,
      communityName: p.community_name,
      actorName: p.author_name,
      actorId: p.author_id,
      source: "feed",
    });
  });

  // 2) Everything people did with my Stromreels, posts and comments: likes, comments, replies,
  //    reposts and saves (strom_activity, filled by the database). Older servers without it → step 3.
  const activity = await loadMyActivity();
  if (activity) { out.push(...activity); return out; }

  // 3) Comments on my posts, and replies to my comments on them
  const myPosts = await loadFeed({ mode: "user", userId: me, sort: "new", limit: 12 }).catch(() => [] as Post[]);
  const withComments = myPosts.filter((p) => p.comment_count > 0).slice(0, 8);
  const lists = await Promise.all(
    withComments.map((p) => loadComments(p.id).then((c) => ({ p, c })).catch(() => ({ p, c: [] as PostComment[] })))
  );
  lists.forEach(({ p, c }) => {
    const myCommentIds = new Set(c.filter((x) => x.is_mine).map((x) => x.id));
    c.forEach((cm) => {
      if (cm.is_mine || cm.author_id === me) return;
      if (now - new Date(cm.created_at).getTime() > COMMENTS_WINDOW_MS) return;
      const isReply = !!cm.parent_id && myCommentIds.has(cm.parent_id);
      out.push({
        id: `stromer-comment-${cm.id}`,
        kind: isReply ? "post_reply" : "post_comment",
        title: isReply ? `${cm.author_name} replied to you` : `${cm.author_name} commented on your post`,
        body: `"${String(cm.body || "").slice(0, 120)}" · ${postTitle(p)}`,
        createdAt: cm.created_at,
        postId: p.id,
        communityId: p.community_id,
        communityName: p.community_name,
        actorName: cm.author_name,
        actorId: cm.author_id,
        source: "feed",
      });
    });
  });
  return out;
}

// ---------- strom_activity ----------
const ACTIVITY_TEXT: Record<string, Record<string, string>> = {
  reel: { like: "liked your Stromreel", comment: "commented on your Stromreel", repost: "reposted your Stromreel", save: "saved your Stromreel", reply: "replied to you" },
  post: { like: "liked your post", comment: "commented on your post", repost: "reposted your post", save: "saved your post", reply: "replied to you" },
  news: { like: "liked your comment", comment: "replied to you", repost: "reposted your comment", save: "saved your comment", reply: "replied to you" },
};
const activityKind = (target: string, kind: string): CommunityActivityKind =>
  target === "news" ? "news_reply" : (`${target === "reel" ? "reel" : "post"}_${kind}` as CommunityActivityKind);

/** People's likes, comments, replies, reposts and saves on my things. Null when the server doesn't have it yet. */
async function loadMyActivity(): Promise<CommunityActivity[] | null> {
  const { data, error } = await supabase.rpc("my_activity", { p_days: NOTIFICATION_KEEP_DAYS });
  if (error) return null;
  return (data || []).map((r: any) => {
    const quote = r.preview ? (r.kind === "comment" || r.kind === "reply" ? `"${r.preview}"` : r.preview) : "";
    return {
      id: `activity-${r.id}`,
      kind: activityKind(r.target, r.kind),
      title: `${r.actor_name || "A Stromer"} ${ACTIVITY_TEXT[r.target]?.[r.kind] || "interacted with your post"}`,
      body: quote || (r.target === "reel" ? "Your Stromreel" : "Tap to see it"),
      createdAt: r.created_at,
      postId: r.post_id || null,
      newsId: r.news_id || null,
      reelId: r.reel_id || null,
      actorName: r.actor_name || null,
      actorId: r.actor_id || null,
      source: "feed" as const,
    };
  });
}

/** Live: someone just liked / commented / reposted / saved something of mine. */
export function subscribeToMyActivity(onChange: () => void) {
  let ch: any = null;
  let off = false;
  getMyUserId().then((me) => {
    if (!me || off) return;
    ch = supabase
      .channel(`my-activity-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "strom_activity", filter: `recipient_id=eq.${me}` }, () => {
        activityMemo = null;
        onChange();
        emit();
      })
      .subscribe();
  });
  return () => { off = true; if (ch) supabase.removeChannel(ch); };
}

let activityMemo: { at: number; list: CommunityActivity[] } | null = null;
let activityInFlight: Promise<CommunityActivity[]> | null = null;

/** Everything that happened in my Stromers communities, newest first. */
export async function getCommunityActivity(force = false): Promise<CommunityActivity[]> {
  if (!force && activityMemo && Date.now() - activityMemo.at < ACTIVITY_TTL_MS) return activityMemo.list;
  if (activityInFlight) return activityInFlight;
  activityInFlight = (async () => {
    const cacheKey = await userKey(ACTIVITY_CACHE_KEY);
    let fromServer: CommunityActivity[] | null = null;
    try {
      fromServer = await activityFromServer();
      AsyncStorage.setItem(cacheKey, JSON.stringify(fromServer.slice(0, 150))).catch(() => {});
    } catch {}
    if (!fromServer) {
      // Offline: show what we found last time
      try { fromServer = JSON.parse((await AsyncStorage.getItem(cacheKey)) || "[]"); } catch { fromServer = []; }
    }
    const server = fromServer || [];
    let pushed: CommunityActivity[] = [];
    try { pushed = JSON.parse((await AsyncStorage.getItem(await userKey(PUSH_INBOX_KEY))) || "[]"); } catch {}

    // A push and the server can describe the same thing — keep the server's version
    const samePost = (a: CommunityActivity, b: CommunityActivity) =>
      !!a.postId && a.postId === b.postId &&
      (a.kind === b.kind || ((a.kind === "post_new" || a.kind === "post_alert") && (b.kind === "post_new" || b.kind === "post_alert"))) &&
      Math.abs(new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) < 10 * 60 * 1000;
    const list = [...server, ...pushed.filter((p) => !server.some((f) => samePost(f, p)))]
      .filter((a) => Date.now() - new Date(a.createdAt).getTime() < KEEP_MS)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    activityMemo = { at: Date.now(), list };
    return list;
  })();
  try { return await activityInFlight; } finally { activityInFlight = null; }
}
