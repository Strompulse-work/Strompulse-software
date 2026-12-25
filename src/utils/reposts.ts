// src/utils/reposts.ts — repost a post or a Strompulse News story (supabase/information_v2.sql)
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { Post, emitPostChanged, getPostsByIds } from "./communities";
import { NewsItem, emitNewsChanged, getNewsByIds } from "./news";

/** Someone's repost, with the post or story it's about (exactly one of them). */
export type Repost = { id: string; user_id: string; user_name: string; created_at: string; post?: Post; news?: NewsItem };

export async function toggleRepost(item: { post?: Post; news?: NewsItem }) {
  const x = (item.post || item.news)!;
  const emit = (patch: { reposted_by_me: boolean; repost_count: number }) =>
    item.post ? emitPostChanged(x.id, patch) : emitNewsChanged(x.id, patch);
  const on = !x.reposted_by_me;
  emit({ reposted_by_me: on, repost_count: Math.max(0, x.repost_count + (on ? 1 : -1)) });
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase.rpc("toggle_repost", { p_post: item.post?.id || null, p_news: item.news?.id || null });
    if (error) throw error;
    const row = (data || [])[0];
    if (row) emit({ reposted_by_me: row.reposted, repost_count: row.repost_count });
  } catch (e) {
    emit({ reposted_by_me: x.reposted_by_me, repost_count: x.repost_count });
    throw e;
  }
}

/** Latest reposts from everyone, or from one person. */
export async function loadReposts(userId?: string | null, limit = 30): Promise<Repost[]> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("repost_feed", { p_user: userId || null, p_limit: limit });
  if (error) throw error;
  const rows = (data || []) as { id: string; user_id: string; user_name: string; post_id: string | null; news_id: string | null; created_at: string }[];
  const ids = (key: "post_id" | "news_id") => [...new Set(rows.map((r) => r[key]).filter(Boolean))] as string[];
  const [posts, news] = await Promise.all([getPostsByIds(ids("post_id")), getNewsByIds(ids("news_id"))]);
  return rows
    .map(({ post_id, news_id, ...r }) => ({ ...r, post: posts.find((p) => p.id === post_id), news: news.find((n) => n.id === news_id) }))
    .filter((r) => r.post || r.news);
}

/** Keeps reposts in step with likes, comments and edits made anywhere (patch null = post deleted). */
export const patchReposts = (list: Repost[], id: string, patch: Partial<Post> | Partial<NewsItem> | null): Repost[] =>
  patch === null
    ? list.filter((r) => r.post?.id !== id)
    : (patch as Partial<NewsItem>).hidden
    ? list.filter((r) => r.news?.id !== id)
    : list.map((r) =>
        r.post?.id === id ? { ...r, post: { ...r.post, ...(patch as Partial<Post>) } }
        : r.news?.id === id ? { ...r, news: { ...r.news, ...(patch as Partial<NewsItem>) } }
        : r);
