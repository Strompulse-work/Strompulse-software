// src/utils/news.ts — STROMPULSE NEWS: automated updates about electricity, security and safety.
// The `strompulse-news` Edge Function collects them from Nigerian news sources every 30 minutes
// into the `strompulse_news` table (see supabase/strompulse_news.sql + strompulse_news_v2.sql).
// The Information tab mixes them into the "For you" feed, labelled AUTOMATED UPDATE. Each one opens
// in its own page in the app, and can be liked, saved and shared to chats.
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyUserId } from "./chat";
import type { PostCategory } from "./communities";

export type NewsItem = {
  id: string;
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
  liked_by_me: boolean;
  saved_by_me: boolean;
};

const COLUMNS = "id, title, summary, body, image_url, images, source_url, source_name, category, region, published_at";
const COLUMNS_V1 = "id, title, summary, image_url, source_url, source_name, category, region, published_at";

// ---------- live updates between screens (likes / saves) ----------
type NewsListener = (id: string, patch: Partial<NewsItem>) => void;
const listeners = new Set<NewsListener>();
export const onNewsChanged = (fn: NewsListener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = (id: string, patch: Partial<NewsItem>) => listeners.forEach((fn) => { try { fn(id, patch); } catch {} });

/** Adds like counts and my likes / saves to a list of stories. */
async function withStats(rows: any[]): Promise<NewsItem[]> {
  const base = rows.map((r) => ({
    ...r,
    body: r.body ?? null,
    images: Array.isArray(r.images) && r.images.length ? r.images : r.image_url ? [r.image_url] : [],
    like_count: 0, liked_by_me: false, saved_by_me: false,
  })) as NewsItem[];
  if (!base.length) return base;
  const ids = base.map((n) => n.id);
  const me = await getMyUserId();
  try {
    const [likes, saves] = await Promise.all([
      supabase.from("strompulse_news_likes").select("news_id, user_id").in("news_id", ids),
      me ? supabase.from("strompulse_news_saves").select("news_id").eq("user_id", me).in("news_id", ids) : Promise.resolve({ data: [] as any[] }),
    ]);
    const counts = new Map<string, number>();
    const mine = new Set<string>();
    (likes.data || []).forEach((l: any) => {
      counts.set(l.news_id, (counts.get(l.news_id) || 0) + 1);
      if (l.user_id === me) mine.add(l.news_id);
    });
    const saved = new Set(((saves as any).data || []).map((s: any) => s.news_id));
    base.forEach((n) => { n.like_count = counts.get(n.id) || 0; n.liked_by_me = mine.has(n.id); n.saved_by_me = saved.has(n.id); });
  } catch {}
  return base;
}

const selectNews = async (build: (cols: string) => any) => {
  let { data, error } = await build(COLUMNS);
  // body / images columns not added yet (strompulse_news_v2.sql) → still show the news
  if (error && /column|schema cache/i.test(error.message)) ({ data, error } = await build(COLUMNS_V1));
  if (error) return [];
  return data || [];
};

/** Latest news, newest first. Returns [] if the table isn't set up yet or you're offline. */
export async function loadNews(opts: { limit?: number; before?: string | null } = {}): Promise<NewsItem[]> {
  try {
    await ensureSupabaseSession();
    const rows = await selectNews((cols) => {
      let q = supabase.from("strompulse_news").select(cols).order("published_at", { ascending: false }).limit(opts.limit ?? 20);
      if (opts.before) q = q.lt("published_at", opts.before);
      return q;
    });
    return withStats(rows);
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
  emit(n.id, { liked_by_me: liked, like_count: Math.max(0, n.like_count + (liked ? 1 : -1)) });
  try {
    await ensureSupabaseSession();
    const me = await getMyUserId();
    const { error } = liked
      ? await supabase.from("strompulse_news_likes").insert({ news_id: n.id, user_id: me })
      : await supabase.from("strompulse_news_likes").delete().eq("news_id", n.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emit(n.id, { liked_by_me: n.liked_by_me, like_count: n.like_count });
    throw e;
  }
}

export async function toggleNewsSave(n: NewsItem) {
  const saved = !n.saved_by_me;
  emit(n.id, { saved_by_me: saved });
  try {
    await ensureSupabaseSession();
    const me = await getMyUserId();
    const { error } = saved
      ? await supabase.from("strompulse_news_saves").insert({ news_id: n.id, user_id: me })
      : await supabase.from("strompulse_news_saves").delete().eq("news_id", n.id).eq("user_id", me);
    if (error && !/duplicate/i.test(error.message)) throw error;
  } catch (e) {
    emit(n.id, { saved_by_me: n.saved_by_me });
    throw e;
  }
}

/** Keeps a list of stories in step with likes / saves made anywhere in the app. */
export const patchNewsList = (list: NewsItem[], id: string, patch: Partial<NewsItem>) =>
  list.map((n) => (n.id === id ? { ...n, ...patch } : n));

/** Text used when sharing a story outside the app. */
export const newsShareText = (n: NewsItem) => `${n.title}\n\n${n.summary ? `${n.summary}\n\n` : ""}${n.source_url}\n\n— via StromPulse News`;
