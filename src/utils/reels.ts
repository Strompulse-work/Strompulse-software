// src/utils/reels.ts — STROMREELS: short videos of what is happening in Nigeria, posted by users
// (like TikTok: like, comment, repost, share, save). Tables + storage: supabase/strompulse_v3.sql + strompulse_v4.sql.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyUserId } from "./chat";

export type Reel = {
  id: string;
  user_id: string | null;
  author_name: string;
  caption: string;
  video_url: string;
  thumb_url: string | null;
  place: string | null;
  topic?: string | null;
  duration: number | null;
  is_sample: boolean;
  share_count: number;
  created_at: string;
  like_count: number;
  comment_count: number;
  repost_count: number;
  liked_by_me: boolean;
  reposted_by_me: boolean;
  saved_by_me?: boolean;
  sort_at?: string;           // when it was posted / reposted / liked / saved (profile lists)
  reposter_id?: string | null;   // someone I've interacted with reposted it → "<name> reposted"
  reposter_name?: string | null;
};

export type ReelListKind = "all" | "posted" | "reposted" | "liked" | "saved";
export const REEL_TOPICS = ["News", "Traffic", "Electricity", "Safety", "Weather", "Market", "Sports", "Music", "Faith", "Events", "Food", "Fun"];
/** Videos bigger than this can't be posted (the storage limit). */
export const REEL_MAX_MB = 100;
export const REEL_MAX_SECONDS = 180;

export type ReelComment = { id: string; reel_id: string; user_id: string; author_name: string; body: string; created_at: string };

const BUCKET = "reels";

const toReel = (r: any): Reel => ({
  ...r,
  like_count: Number(r.like_count || 0),
  comment_count: Number(r.comment_count || 0),
  repost_count: Number(r.repost_count || 0),
  share_count: Number(r.share_count || 0),
  liked_by_me: !!r.liked_by_me,
  reposted_by_me: !!r.reposted_by_me,
  saved_by_me: !!r.saved_by_me,
});

/** Newest reels first. Throws when the table isn't set up yet or there's no connection. */
export async function loadReels(before?: string | null, limit = 12): Promise<Reel[]> {
  return loadReelList({ kind: "all", before, limit });
}

/** A list for the feed or a reel profile tab. Liked / saved are always mine. */
export async function loadReelList(o: { kind: ReelListKind; userId?: string | null; author?: string | null; before?: string | null; limit?: number }): Promise<Reel[]> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("reel_list", {
    p_kind: o.kind, p_user: o.userId || null, p_author: o.author || null, p_limit: o.limit ?? 12, p_before: o.before || null,
  });
  if (error) {
    // strompulse_v4.sql not run yet → the plain feed still works
    if (o.kind === "all" && /reel_list|schema cache|does not exist/i.test(error.message)) {
      const old = await supabase.rpc("reel_feed", { p_limit: o.limit ?? 12, p_before: o.before || null });
      if (old.error) throw old.error;
      return (old.data || []).map(toReel);
    }
    throw error;
  }
  return (data || []).map(toReel);
}

/** People I've interacted with (chats, emergency contacts, SOS / location shares). Their reposts reach me. */
export async function loadReelCircle(): Promise<Set<string>> {
  try {
    const { data } = await supabase.rpc("my_reel_circle");
    return new Set((data as string[]) || []);
  } catch {
    return new Set();
  }
}

/** Copies my emergency contacts' numbers to the server (only the numbers), so reposts reach them. */
let lastSync = "";
export function syncEmergencyContacts(phones: string[]) {
  const list = [...new Set(phones.map((p) => String(p || "").replace(/\D/g, "").slice(-10)).filter((p) => p.length === 10))].sort();
  const key = list.join(",");
  if (key === lastSync) return;
  lastSync = key;
  supabase.rpc("sync_emergency_contacts", { p_phones: list }).then(() => {}, () => { lastSync = ""; });
}

// ---------- live (realtime) ----------
type Activity =
  | { kind: "reel"; reel: any }
  | { kind: "like" | "repost"; reelId: string; userId: string; on: boolean; at: string }
  | { kind: "comment"; reelId: string; userId: string; on: boolean; comment?: ReelComment; id?: string };

/** Everything happening on Stromreels as it happens: new reels, likes, reposts, comments. */
export function subscribeToReelActivity(fn: (a: Activity) => void) {
  const ch = supabase.channel(`stromreels-${Math.random().toString(36).slice(2, 8)}`);
  ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "strom_reels" }, (p: any) => fn({ kind: "reel", reel: p.new }));
  ch.on("postgres_changes", { event: "DELETE", schema: "public", table: "strom_reels" }, (p: any) => { if (p.old?.id) emit(p.old.id, null); });
  (["like", "repost"] as const).forEach((k) => {
    const table = k === "like" ? "strom_reel_likes" : "strom_reel_reposts";
    ch.on("postgres_changes", { event: "*", schema: "public", table }, (p: any) => {
      const row = p.eventType === "DELETE" ? p.old : p.new;
      if (row?.reel_id) fn({ kind: k, reelId: row.reel_id, userId: row.user_id, on: p.eventType !== "DELETE", at: row.created_at || new Date().toISOString() });
    });
  });
  ch.on("postgres_changes", { event: "*", schema: "public", table: "strom_reel_comments" }, (p: any) => {
    const row = p.eventType === "DELETE" ? p.old : p.new;
    if (row?.reel_id) fn({ kind: "comment", reelId: row.reel_id, userId: row.user_id, on: p.eventType !== "DELETE", comment: p.eventType === "DELETE" ? undefined : row, id: row.id });
  });
  ch.subscribe();
  return () => { supabase.removeChannel(ch); };
}

/** Change a reel's numbers on every open screen (used by live updates from other people). */
export const patchReel = (id: string, patch: Partial<Reel>) => emit(id, patch);

export type ReelStats = { posts: number; likes: number; reposts: number };
export async function loadReelStats(userId?: string | null, author?: string | null): Promise<ReelStats> {
  try {
    const { data } = await supabase.rpc("reel_profile_stats", { p_user: userId || null, p_author: author || null });
    const r = (data || [])[0] || {};
    return { posts: Number(r.posts || 0), likes: Number(r.likes || 0), reposts: Number(r.reposts || 0) };
  } catch {
    return { posts: 0, likes: 0, reposts: 0 };
  }
}

export async function getReel(id: string): Promise<Reel | null> {
  const list = await loadReels(null, 50).catch(() => [] as Reel[]);
  return list.find((r) => r.id === id) || null;
}

// ---------- live updates between screens ----------
type Listener = (id: string, patch: Partial<Reel> | null) => void;
const listeners = new Set<Listener>();
export const onReelChanged = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = (id: string, patch: Partial<Reel> | null) => listeners.forEach((fn) => { try { fn(id, patch); } catch {} });

export async function toggleReelLike(r: Reel) {
  const liked = !r.liked_by_me;
  emit(r.id, { liked_by_me: liked, like_count: Math.max(0, r.like_count + (liked ? 1 : -1)) });
  try {
    const me = await getMyUserId();
    const { error } = liked
      ? await supabase.from("strom_reel_likes").insert({ reel_id: r.id, user_id: me })
      : await supabase.from("strom_reel_likes").delete().eq("reel_id", r.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emit(r.id, { liked_by_me: r.liked_by_me, like_count: r.like_count });
    throw e;
  }
}

export async function toggleReelRepost(r: Reel) {
  const on = !r.reposted_by_me;
  emit(r.id, { reposted_by_me: on, repost_count: Math.max(0, r.repost_count + (on ? 1 : -1)) });
  try {
    const me = await getMyUserId();
    const { error } = on
      ? await supabase.from("strom_reel_reposts").insert({ reel_id: r.id, user_id: me })
      : await supabase.from("strom_reel_reposts").delete().eq("reel_id", r.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emit(r.id, { reposted_by_me: r.reposted_by_me, repost_count: r.repost_count });
    throw e;
  }
}

export async function toggleReelSave(r: Reel) {
  const on = !r.saved_by_me;
  emit(r.id, { saved_by_me: on });
  try {
    const me = await getMyUserId();
    const { error } = on
      ? await supabase.from("strom_reel_saves").insert({ reel_id: r.id, user_id: me })
      : await supabase.from("strom_reel_saves").delete().eq("reel_id", r.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emit(r.id, { saved_by_me: r.saved_by_me });
    throw e;
  }
}

/** Change the caption, place or topic of my own reel (the video stays). */
export async function editReel(r: Reel, c: { caption: string; place?: string | null; topic?: string | null }) {
  await ensureSupabaseSession();
  const { error } = await supabase.rpc("edit_reel", { p_reel: r.id, p_caption: c.caption.trim(), p_place: c.place || null, p_topic: c.topic || null });
  if (error) throw error;
  emit(r.id, { caption: c.caption.trim().slice(0, 500), place: c.place?.trim() || null, topic: c.topic || null });
}

export function recordReelShare(r: Reel) {
  emit(r.id, { share_count: r.share_count + 1 });
  supabase.rpc("reel_shared", { p_reel: r.id }).then(() => {}, () => {});
}

export async function loadReelComments(reelId: string): Promise<ReelComment[]> {
  const { data, error } = await supabase
    .from("strom_reel_comments")
    .select("id, reel_id, user_id, author_name, body, created_at")
    .eq("reel_id", reelId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return data || [];
}

export async function addReelComment(r: Reel, body: string): Promise<ReelComment> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  if (!me) throw new Error("not_authenticated");
  const name = (await AsyncStorage.getItem("global_name")) || "Stromer";
  const { data, error } = await supabase
    .from("strom_reel_comments")
    .insert({ reel_id: r.id, user_id: me, author_name: name, body: body.trim().slice(0, 500) })
    .select("id, reel_id, user_id, author_name, body, created_at")
    .single();
  if (error) throw error;
  emit(r.id, { comment_count: r.comment_count + 1 });
  return data as ReelComment;
}

export async function deleteReelComment(r: Reel, id: string) {
  const { error } = await supabase.from("strom_reel_comments").delete().eq("id", id);
  if (error) throw error;
  emit(r.id, { comment_count: Math.max(0, r.comment_count - 1) });
}

// A new reel of mine → the Stromreels feed puts it first
type PostedListener = (r: Reel) => void;
const posted = new Set<PostedListener>();
export const onReelPosted = (fn: PostedListener) => { posted.add(fn); return () => { posted.delete(fn); }; };

/** Uploads a video from the phone and posts it as my reel. onProgress gets a short status line. */
export async function postReel(a: {
  uri: string; mimeType?: string | null; duration?: number | null; caption: string; place?: string | null; topic?: string | null;
  thumbUri?: string | null; onProgress?: (s: string) => void;
}): Promise<Reel> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  if (!me) throw new Error("not_authenticated");
  const fromUri = a.uri.split("?")[0].split(".").pop()?.toLowerCase() || "";
  const ext = fromUri === "mov" ? "mov" : "mp4";
  const mime = a.mimeType || (ext === "mov" ? "video/quicktime" : "video/mp4");
  const path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bucket = supabase.storage.from(BUCKET);
  a.onProgress?.("Uploading your video…");
  const form = new FormData();
  form.append("file", { uri: a.uri, name: `reel.${ext}`, type: mime } as any);
  let { error } = await bucket.upload(path, form as any, { contentType: mime, upsert: false });
  if (error) {
    const buf = await (await fetch(a.uri)).arrayBuffer();
    ({ error } = await bucket.upload(path, buf, { contentType: mime, upsert: true }));
  }
  if (error) throw error;
  // Cover picture (best effort: the reel still posts without one)
  let thumb: string | null = null;
  if (a.thumbUri) {
    try {
      a.onProgress?.("Adding the cover picture…");
      const tPath = path.replace(/\.\w+$/, ".jpg");
      const tf = new FormData();
      tf.append("file", { uri: a.thumbUri, name: "cover.jpg", type: "image/jpeg" } as any);
      const up = await bucket.upload(tPath, tf as any, { contentType: "image/jpeg", upsert: true });
      if (!up.error) thumb = bucket.getPublicUrl(tPath).data.publicUrl;
    } catch {}
  }
  a.onProgress?.("Posting…");
  const name = (await AsyncStorage.getItem("global_name")) || "Stromer";
  const dur = a.duration ? (a.duration > 1000 ? a.duration / 1000 : a.duration) : null;
  const row: any = {
    user_id: me, author_name: name, caption: a.caption.trim().slice(0, 500),
    video_url: bucket.getPublicUrl(path).data.publicUrl, thumb_url: thumb, place: a.place || null, duration: dur,
  };
  if (a.topic) row.topic = a.topic;
  let { data, error: insErr } = await supabase.from("strom_reels").insert(row).select().single();
  if (insErr && /topic/i.test(insErr.message)) {
    delete row.topic;
    ({ data, error: insErr } = await supabase.from("strom_reels").insert(row).select().single());
  }
  if (insErr) throw insErr;
  const reel = toReel({ ...data, like_count: 0, comment_count: 0, repost_count: 0 });
  posted.forEach((fn) => { try { fn(reel); } catch {} });
  return reel;
}

export async function deleteReel(r: Reel) {
  const { error } = await supabase.from("strom_reels").delete().eq("id", r.id);
  if (error) throw error;
  emit(r.id, null);
}

export const reelLink = (id: string) => `https://strompulse.com/?reel=${id}`;
export const reelShareText = (r: Reel) =>
  `${r.author_name} on Stromreels${r.place ? ` · ${r.place}` : ""}: ${r.caption ? `"${r.caption.slice(0, 140)}"` : ""} ${reelLink(r.id)}`.trim();

export function reelErrorMessage(e: any): string {
  const msg = String(e?.message || e || "");
  if (/reel_feed|reel_list|strom_reel|edit_reel|schema cache|does not exist/i.test(msg)) return "Stromreels isn't fully switched on yet. Please try again later.";
  if (/not_your_reel/i.test(msg)) return "You can only edit your own reels.";
  if (/network|fetch|timeout/i.test(msg)) return "Check your internet connection and try again.";
  if (/payload too large|exceeded|size/i.test(msg)) return "That video is too big. Pick one under 100 MB.";
  return "Something went wrong. Please try again.";
}
