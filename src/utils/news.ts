// src/utils/news.ts — STROMPULSE NEWS: automated updates about electricity, security and safety.
// The `strompulse-news` Edge Function collects them from Nigerian news sources every 15 minutes
// into the `strompulse_news` table (see supabase/strompulse_news.sql + strompulse_news_v2.sql).
// The Information tab mixes them into the "For you" feed, labelled AUTOMATED UPDATE. Each one opens
// in its own page in the app, and can be liked, saved and shared to chats.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyUserId } from "./chat";
import type { PostCategory, PostComment } from "./communities";

export type NewsItem = {
  id: string;
  hidden?: boolean;             // set only in a change event: the person hid this story
  title: string;
  summary: string | null;
  body: string | null;          // full article text (paragraphs separated by blank lines)
  image_url: string | null;
  images: string[];
  source_url: string;
  source_name: string | null;
  category: PostCategory;
  region: string | null;
  published_at: string;
  like_count: number;
  comment_count: number;
  repost_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  reposted_by_me: boolean;
  emergency_kind?: string | null;   // fire, explosion, flood… when Strompulse sent an emergency alert about it
  emergency_place?: string | null;
  emergency_at?: string | null;
  video_id?: string | null;         // a TV news video (YouTube), shown with sound in Stromreels
};

const COLUMNS = "id, title, summary, body, image_url, images, source_url, source_name, category, region, published_at, comment_count, repost_count, emergency_kind, emergency_place, emergency_at, video_id";
const COLUMNS_V2 = "id, title, summary, body, image_url, images, source_url, source_name, category, region, published_at, comment_count, repost_count, emergency_kind, emergency_place, emergency_at";
const COLUMNS_V1 = "id, title, summary, image_url, source_url, source_name, category, region, published_at";

// ---------- live updates between screens (likes / saves) ----------
type NewsListener = (id: string, patch: Partial<NewsItem>) => void;
const listeners = new Set<NewsListener>();
export const onNewsChanged = (fn: NewsListener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const emitNewsChanged = (id: string, patch: Partial<NewsItem>) => listeners.forEach((fn) => { try { fn(id, patch); } catch {} });

// ---------- stories the person chose to hide ("I don't want to see this") ----------
// Kept on the phone. Hidden stories are left out of every news list from then on.
const HIDDEN_KEY = "strompulse_hidden_news_v1";
let hiddenIds: Set<string> | null = null;
const loadHidden = async (): Promise<Set<string>> => {
  if (hiddenIds) return hiddenIds;
  try { hiddenIds = new Set<string>(JSON.parse((await AsyncStorage.getItem(HIDDEN_KEY)) || "[]")); }
  catch { hiddenIds = new Set<string>(); }
  return hiddenIds;
};
export const isNewsHidden = (id: string) => !!hiddenIds?.has(id);
/** Hides a story for this person and removes it from every list on screen. */
export async function hideNews(id: string) {
  const set = await loadHidden();
  set.add(id);
  try { await AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify([...set].slice(-1000))); } catch {}
  emitNewsChanged(id, { hidden: true });
}

/** Adds like counts and my likes / saves to a list of stories. */
async function withStats(rows: any[]): Promise<NewsItem[]> {
  const base = rows.map((r) => ({
    ...r,
    body: r.body ?? null,
    images: Array.isArray(r.images) && r.images.length ? r.images : r.image_url ? [r.image_url] : [],
    like_count: 0, liked_by_me: false, saved_by_me: false, reposted_by_me: false,
    comment_count: r.comment_count || 0, repost_count: r.repost_count || 0,
  })) as NewsItem[];
  if (!base.length) return base;
  const ids = base.map((n) => n.id);
  const me = await getMyUserId();
  try {
    const [likes, saves, reposts] = await Promise.all([
      supabase.from("strompulse_news_likes").select("news_id, user_id").in("news_id", ids),
      me ? supabase.from("strompulse_news_saves").select("news_id").eq("user_id", me).in("news_id", ids) : Promise.resolve({ data: [] as any[] }),
      me ? supabase.from("strom_reposts").select("news_id").eq("user_id", me).in("news_id", ids) : Promise.resolve({ data: [] as any[] }),
    ]);
    const counts = new Map<string, number>();
    const mine = new Set<string>();
    (likes.data || []).forEach((l: any) => {
      counts.set(l.news_id, (counts.get(l.news_id) || 0) + 1);
      if (l.user_id === me) mine.add(l.news_id);
    });
    const saved = new Set(((saves as any).data || []).map((s: any) => s.news_id));
    const reposted = new Set(((reposts as any).data || []).map((s: any) => s.news_id));
    base.forEach((n) => { n.reposted_by_me = reposted.has(n.id); n.like_count = counts.get(n.id) || 0; n.liked_by_me = mine.has(n.id); n.saved_by_me = saved.has(n.id); });
  } catch {}
  return base;
}

const selectNews = async (build: (cols: string) => any) => {
  let { data, error } = await build(COLUMNS);
  // body / images columns not added yet (strompulse_news_v2.sql) → still show the news
  if (error && /video_id/i.test(error.message)) ({ data, error } = await build(COLUMNS_V2));
  if (error && /column|schema cache/i.test(error.message)) ({ data, error } = await build(COLUMNS_V1));
  if (error) return [];
  return data || [];
};

/** Latest news, newest first. Returns [] if the table isn't set up yet or you're offline. */
/** videos: "exclude" (default, the Information feed: articles only), "only" (TV news videos) or "include". */
export async function loadNews(opts: { limit?: number; before?: string | null; videos?: "exclude" | "only" | "include" } = {}): Promise<NewsItem[]> {
  try {
    await ensureSupabaseSession();
    const videos = opts.videos ?? "exclude";
    const rows = await selectNews((cols) => {
      let q = supabase.from("strompulse_news").select(cols).order("published_at", { ascending: false }).limit(opts.limit ?? 20);
      if (opts.before) q = q.lt("published_at", opts.before);
      if (cols.includes("video_id")) {
        if (videos === "exclude") q = q.is("video_id", null);
        if (videos === "only") q = q.not("video_id", "is", null);
      } else if (videos === "only") {
        q = q.eq("id", "00000000-0000-0000-0000-000000000000"); // no video column yet → no videos
      }
      return q;
    });
    const hidden = await loadHidden();
    return withStats(rows.filter((r: any) => !hidden.has(r.id)));
  } catch {
    return [];
  }
}

export async function getNews(id: string): Promise<NewsItem | null> {
  try {
    await ensureSupabaseSession();
    const rows = await selectNews((cols) => supabase.from("strompulse_news").select(cols).eq("id", id).limit(1));
    return (await withStats(rows))[0] || null;
  } catch {
    return null;
  }
}

/** Stories I saved, newest save first. */
export async function loadSavedNews(): Promise<NewsItem[]> {
  try {
    await ensureSupabaseSession();
    const me = await getMyUserId();
    if (!me) return [];
    const { data } = await supabase.from("strompulse_news_saves").select("news_id, created_at").eq("user_id", me).order("created_at", { ascending: false }).limit(100);
    const ids = (data || []).map((r: any) => r.news_id);
    if (!ids.length) return [];
    const rows = await selectNews((cols) => supabase.from("strompulse_news").select(cols).in("id", ids));
    const items = await withStats(rows);
    return ids.map((id: string) => items.find((n) => n.id === id)).filter(Boolean) as NewsItem[];
  } catch {
    return [];
  }
}

export async function toggleNewsLike(n: NewsItem) {
  const liked = !n.liked_by_me;
  emitNewsChanged(n.id, { liked_by_me: liked, like_count: Math.max(0, n.like_count + (liked ? 1 : -1)) });
  try {
    await ensureSupabaseSession();
    const me = await getMyUserId();
    const { error } = liked
      ? await supabase.from("strompulse_news_likes").insert({ news_id: n.id, user_id: me })
      : await supabase.from("strompulse_news_likes").delete().eq("news_id", n.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emitNewsChanged(n.id, { liked_by_me: n.liked_by_me, like_count: n.like_count });
    throw e;
  }
}

export async function toggleNewsSave(n: NewsItem) {
  const saved = !n.saved_by_me;
  emitNewsChanged(n.id, { saved_by_me: saved });
  try {
    await ensureSupabaseSession();
    const me = await getMyUserId();
    const { error } = saved
      ? await supabase.from("strompulse_news_saves").insert({ news_id: n.id, user_id: me })
      : await supabase.from("strompulse_news_saves").delete().eq("news_id", n.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emitNewsChanged(n.id, { saved_by_me: n.saved_by_me });
    throw e;
  }
}

/** Keeps a list of stories in step with likes / saves made anywhere in the app. */
export const patchNewsList = (list: NewsItem[], id: string, patch: Partial<NewsItem>) =>
  patch.hidden ? list.filter((n) => n.id !== id) : list.map((n) => (n.id === id ? { ...n, ...patch } : n));

/** Stories by id, in the order asked for (used for reposts). */
export async function getNewsByIds(ids: string[]): Promise<NewsItem[]> {
  if (!ids.length) return [];
  const items = await withStats(await selectNews((cols) => supabase.from("strompulse_news").select(cols).in("id", ids)));
  return ids.map((id) => items.find((x) => x.id === id)).filter(Boolean) as NewsItem[];
}

/** Emergencies Strompulse alerted everyone about in the last hours, newest first. */
export async function loadEmergencies(hours: number): Promise<NewsItem[]> {
  try {
    await ensureSupabaseSession();
    const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
    const { data, error } = await supabase.from("strompulse_news").select(COLUMNS).gte("emergency_at", since).order("emergency_at", { ascending: false }).limit(10);
    if (error) return [];
    return withStats(data || []);
  } catch {
    return [];
  }
}

// ---------- comments ----------
export async function loadNewsComments(newsId: string): Promise<PostComment[]> {
  const { data, error } = await supabase.rpc("news_comments", { p_news: newsId });
  if (error) throw error;
  return (data || []) as PostComment[];
}

export async function addNewsComment(newsId: string, body: string, parentId?: string | null) {
  await ensureSupabaseSession();
  const { error } = await supabase.rpc("add_news_comment", { p_news: newsId, p_body: body.trim(), p_parent: parentId || null });
  if (error) throw error;
}

export async function deleteNewsComment(id: string) {
  const { error } = await supabase.rpc("delete_news_comment", { p_id: id });
  if (error) throw error;
}

/** New comments on one story, live. Returns an unsubscribe function. */
export function subscribeToNewsComments(newsId: string, onChange: () => void) {
  const channel = supabase
    .channel(`news-comments-${newsId}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "strompulse_news_comments", filter: `news_id=eq.${newsId}` }, () => onChange())
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

// Shared links go to strompulse.com, never to the newspaper (see postLink in communities.ts)
export const newsLink = (id: string) => `https://strompulse.com/?news=${id}`;

/** Text used when sharing a story outside the app. */
export const newsShareText = (n: NewsItem) =>
  `${n.title}\n\n${n.summary ? `${n.summary}\n\n` : ""}— Strompulse News\nRead it and get the app: ${newsLink(n.id)}`;
