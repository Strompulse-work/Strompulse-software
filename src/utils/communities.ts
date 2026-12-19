// src/utils/communities.ts
// Strompulse Communities — worldwide communities, posts, comments, media, safety tools.
// Database setup: communities_v1.sql. City list, news comments and reposts: information_v2.sql.
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyUserId } from "./chat";

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------
export type CommunityTier = "region" | "city" | "district" | "neighbourhood" | "street" | "place";
// Anything people talk about in Nigeria — not only power, security and safety
export type PostCategory =
  | "general" | "electricity" | "security" | "safety" | "sports" | "music" | "politics"
  | "entertainment" | "business" | "tech" | "education" | "religion";
export type PostTag = "update" | "question" | "alert" | "tip";
export type FeedMode = "joined" | "other" | "community" | "user" | "saved";
export type FeedSort = "new" | "top" | "hot";

export type Community = {
  id?: string;                 // missing until someone opens/joins it for the first time
  key: string;
  name: string;
  tier: CommunityTier;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  country_code?: string | null;
  lat: number;
  lng: number;
  place_id?: string | null;
  member_count: number;
  post_count: number;
  last_post_at?: string | null;
  is_member: boolean;
  distance_km?: number | null;
  notify_alerts?: boolean;
  aliases?: string | null;     // other spellings of a city, e.g. Ile-Ife
};

export type PostMedia = { type: "image" | "video"; url: string; path?: string; width?: number; height?: number; duration?: number };

export type Post = {
  id: string;
  community_id: string;
  community_name: string;
  community_tier: CommunityTier;
  community_city: string | null;
  author_id: string;
  author_name: string;
  category: PostCategory;
  tag: PostTag;
  title: string;
  body: string | null;
  media: PostMedia[];
  comments_enabled: boolean;
  like_count: number;
  comment_count: number;
  share_count: number;
  repost_count: number;
  created_at: string;
  edited_at: string | null;
  liked_by_me: boolean;
  saved_by_me: boolean;
  reposted_by_me: boolean;
  is_member: boolean;
  is_mine: boolean;
};

export type PostComment = {
  id: string;
  post_id: string;
  parent_id: string | null;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  is_mine: boolean;
  can_delete: boolean;
};

export type UserCard = {
  user_id: string; display_name: string; member_since: string; post_count: number;
  community_count: number; blocked_by_me: boolean; is_me: boolean;
};

/** Numbers on a community profile. likes = received on their posts. */
export type UserStats = { posts: number; likes: number; comments: number; reposts: number; cities: number };

export type ReportReason = "off_topic" | "abusive" | "false_info" | "spam" | "violence" | "other";

// ---------------------------------------------------------------------------------------------
// Labels & colours
// ---------------------------------------------------------------------------------------------
export const TIER_LABEL: Record<CommunityTier, string> = {
  region: "State · Region",
  city: "City",
  district: "District",
  neighbourhood: "Neighbourhood · Estate · Campus",
  street: "Street · Landmark",
  place: "Building · Business",
};
export const TIER_ICON: Record<CommunityTier, string> = {
  region: "map", city: "map", district: "grid", neighbourhood: "home", street: "navigation", place: "briefcase",
};

export const CATEGORIES: { id: PostCategory; label: string; icon: string; color: string; bgLight: string; bgDark: string }[] = [
  { id: "general", label: "General", icon: "message-circle", color: "#10BE7E", bgLight: "#E3F7EE", bgDark: "rgba(16,190,126,0.15)" },
  { id: "electricity", label: "Electricity", icon: "zap", color: "#F59E0B", bgLight: "#FEF3C7", bgDark: "rgba(245,158,11,0.15)" },
  { id: "security", label: "Security", icon: "shield", color: "#3B82F6", bgLight: "#EFF6FF", bgDark: "rgba(59,130,246,0.15)" },
  { id: "safety", label: "Safety", icon: "heart", color: "#EF4444", bgLight: "#FEE2E2", bgDark: "rgba(239,68,68,0.15)" },
  { id: "sports", label: "Sports", icon: "award", color: "#0EA5E9", bgLight: "#E0F2FE", bgDark: "rgba(14,165,233,0.15)" },
  { id: "music", label: "Music", icon: "music", color: "#EC4899", bgLight: "#FCE7F3", bgDark: "rgba(236,72,153,0.15)" },
  { id: "politics", label: "Politics", icon: "flag", color: "#8B5CF6", bgLight: "#EDE9FE", bgDark: "rgba(139,92,246,0.15)" },
  { id: "entertainment", label: "Entertainment", icon: "film", color: "#F97316", bgLight: "#FFEDD5", bgDark: "rgba(249,115,22,0.15)" },
  { id: "business", label: "Business", icon: "briefcase", color: "#14B8A6", bgLight: "#CCFBF1", bgDark: "rgba(20,184,166,0.15)" },
  { id: "tech", label: "Tech", icon: "cpu", color: "#6366F1", bgLight: "#E0E7FF", bgDark: "rgba(99,102,241,0.15)" },
  { id: "education", label: "Education", icon: "book-open", color: "#84CC16", bgLight: "#ECFCCB", bgDark: "rgba(132,204,22,0.15)" },
  { id: "religion", label: "Faith", icon: "sun", color: "#EAB308", bgLight: "#FEF9C3", bgDark: "rgba(234,179,8,0.15)" },
];
export const categoryMeta = (c: PostCategory) => CATEGORIES.find((x) => x.id === c) || CATEGORIES[0];

export const TAGS: { id: PostTag; label: string; icon: string; hint: string }[] = [
  { id: "update", label: "Update", icon: "info", hint: "News or status in the area" },
  { id: "question", label: "Question", icon: "help-circle", hint: "Ask neighbours for help" },
  { id: "alert", label: "Alert", icon: "alert-triangle", hint: "Urgent — members get a ⚠️ ALERT notification" },
  { id: "tip", label: "Tip", icon: "check-circle", hint: "Advice that keeps people safe" },
];
export const tagMeta = (t: PostTag) => TAGS.find((x) => x.id === t) || TAGS[0];

export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: "off_topic", label: "Not suitable for Strompulse" },
  { id: "abusive", label: "Abusive, hateful or harassment" },
  { id: "false_info", label: "False or misleading information" },
  { id: "spam", label: "Spam, scam or advertising" },
  { id: "violence", label: "Violence or dangerous content" },
  { id: "other", label: "Something else" },
];

// ---------------------------------------------------------------------------------------------
// STROMER guidelines
// ---------------------------------------------------------------------------------------------
export const GUIDELINES_VERSION = 1;
const GUIDELINES_KEY = "strompulse_guidelines_v";

export const GUIDELINES: { icon: string; title: string; body: string }[] = [
  { icon: "target", title: "Pick the right topic", body: "Talk about anything happening in Nigeria and choose the topic that fits. Electricity, Security and Safety matter most here: power outages and restorations, voltage problems, billing and prepaid meters, crime alerts, suspicious activity, road and fire safety, emergencies and tips that keep people safe." },
  { icon: "slash", title: "No spam", body: "No adverts, selling, scams or chain messages. Spam is removed and repeated offenders lose access." },
  { icon: "heart", title: "Be respectful", body: "No insults, hate speech, threats, bullying or harassment of anyone — including staff of electricity companies, security agencies or other members." },
  { icon: "check-square", title: "Share what is true", body: "Only post what you have seen or confirmed. Say clearly when something is unconfirmed. False alarms put people in danger." },
  { icon: "eye-off", title: "Protect privacy", body: "Do not post people's phone numbers, home addresses, faces of victims or children, or accuse named people of crimes. Report crimes to the police." },
  { icon: "alert-triangle", title: "Use ⚠️ Alert responsibly", body: "Every post notifies the community's members, and Alerts are marked urgent. Use Alerts only for real situations happening now." },
  { icon: "phone-call", title: "Emergencies first", body: "In danger? Use the SOS button or call emergency services (112 in Nigeria) before posting." },
  { icon: "flag", title: "Report and block", body: "Use ••• on any post or comment to report it or block the person. Posts reported by several members are hidden automatically and reviewed by Strompulse." },
];

export async function hasAcceptedGuidelines(): Promise<boolean> {
  const me = await getMyUserId();
  try {
    if ((await AsyncStorage.getItem(GUIDELINES_KEY + me)) === String(GUIDELINES_VERSION)) return true;
  } catch {}
  try {
    const { data, error } = await supabase.rpc("guidelines_version");
    if (error) throw error;
    const ok = Number(data) >= GUIDELINES_VERSION;
    if (ok) AsyncStorage.setItem(GUIDELINES_KEY + me, String(GUIDELINES_VERSION)).catch(() => {});
    return ok;
  } catch {
    return false;
  }
}

export async function acceptGuidelines() {
  await ensureSupabaseSession();
  const { error } = await supabase.rpc("accept_guidelines", { p_version: GUIDELINES_VERSION });
  if (error) throw error;
  const me = await getMyUserId();
  AsyncStorage.setItem(GUIDELINES_KEY + me, String(GUIDELINES_VERSION)).catch(() => {});
}

// Same rough filter as the database, so people get told before posting
const ABUSIVE = /\b(fuck|fucking|fucker|motherfucker|shit|bitch|bastard|cunt|dick|pussy|asshole|nigger|nigga|faggot|retard|whore|slut|ashawo)\b/i;
export const looksAbusive = (text: string) => ABUSIVE.test(text || "");

// ---------------------------------------------------------------------------------------------
// Friendly errors
// ---------------------------------------------------------------------------------------------
export function communityErrorMessage(e: any): string {
  const msg = String(e?.message || e || "");
  if (/guidelines_required/.test(msg)) return "Couldn't post right now. Please try again.";
  if (/cities_only/.test(msg)) return "Communities are cities only. Join your city instead.";
  if (/not_a_member/.test(msg)) return "Join this community first.";
  if (/inappropriate_content/.test(msg)) return "Your post contains words that aren't allowed in Strompulse communities. Please edit it.";
  if (/slow_down/.test(msg)) return "You're posting too fast. Wait a few minutes and try again.";
  if (/comments_off/.test(msg)) return "The author turned off comments on this post.";
  if (/blocked/.test(msg)) return "You can't interact with this person.";
  if (/invalid_media/.test(msg)) return "One of the photos or videos couldn't be attached. Remove it and try again.";
  if (/invalid_title/.test(msg)) return "Give your post a title (3 to 150 characters).";
  if (/too_many_communities/.test(msg)) return "You can join up to 50 communities. Leave one to join another.";
  if (/not_allowed/.test(msg)) return "You can't do that.";
  if (/not_found/.test(msg)) return "This post or community no longer exists.";
  if (/function .* does not exist|relation .* does not exist|PGRST20[0-9]/i.test(msg)) return "Communities aren't set up yet. Run communities_v1.sql in Supabase.";
  if (/JWT|not_authenticated|row-level security/i.test(msg)) return "Your login needs refreshing. Sign out and sign back in.";
  if (/Payload too large|maximum allowed size|exceeded/i.test(msg)) return "That file is too big. Photos and videos must be under 25 MB.";
  return "Something went wrong. Check your internet connection and try again.";
}

// ---------------------------------------------------------------------------------------------
// Live updates between screens (likes, comments, edits, deletes)
// ---------------------------------------------------------------------------------------------
type PostListener = (postId: string, patch: Partial<Post> | null) => void; // null = deleted
const postListeners = new Set<PostListener>();
export const onPostChanged = (fn: PostListener) => { postListeners.add(fn); return () => { postListeners.delete(fn); }; };
export const emitPostChanged = (postId: string, patch: Partial<Post> | null) => postListeners.forEach((fn) => { try { fn(postId, patch); } catch {} });

type CommunityListener = () => void;
const communityListeners = new Set<CommunityListener>();
export const onCommunitiesChanged = (fn: CommunityListener) => { communityListeners.add(fn); return () => { communityListeners.delete(fn); }; };
export const emitCommunitiesChanged = () => { citiesMemo = null; communityListeners.forEach((fn) => { try { fn(); } catch {} }); };

// ---------------------------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------------------------
export type Coords = { lat: number; lng: number };
const COORDS_KEY = "strompulse_last_coords";
let coordsMemo: Coords | null = null;

/** Where the user is now (falls back to the last known place). Returns null if location is off. */
export async function getMyCoords(ask = true): Promise<Coords | null> {
  try {
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status !== "granted" && ask) status = (await Location.requestForegroundPermissionsAsync()).status;
    if (status === "granted") {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 }).catch(() => null);
      const pos = last || (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      coordsMemo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      AsyncStorage.setItem(COORDS_KEY, JSON.stringify(coordsMemo)).catch(() => {});
      return coordsMemo;
    }
  } catch {}
  if (coordsMemo) return coordsMemo;
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(COORDS_KEY)) || "null");
    if (saved?.lat != null) return (coordsMemo = saved);
  } catch {}
  return null;
}

export const kmBetween = (a: Coords, b: Coords) => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

export const distanceLabel = (km?: number | null) => {
  if (km == null || isNaN(km)) return "";
  if (km < 1) return "< 1 km";
  if (km < 10) return `~${km.toFixed(1).replace(/\.0$/, "")} km`;
  return `~${Math.round(km)} km`;
};

// ---------------------------------------------------------------------------------------------
// Communities are the cities of Nigeria (Ibadan, Ife, Osogbo, Lagos, Abuja…). The list lives in the
// database (supabase/information_v2.sql); nobody can add or join streets, estates or other areas.
// ---------------------------------------------------------------------------------------------
let citiesMemo: { at: number; list: Community[] } | null = null;

/** Every city I can join, by name. With `near`, each one also gets its distance from me. */
export async function listCities(near?: Coords | null, force = false): Promise<Community[]> {
  if (force || !citiesMemo || Date.now() - citiesMemo.at > 5 * 60 * 1000) {
    await ensureSupabaseSession();
    const { data, error } = await supabase.rpc("city_communities");
    if (error) throw error;
    citiesMemo = { at: Date.now(), list: (data || []) as Community[] };
  }
  return citiesMemo.list.map((c) => ({ ...c, distance_km: near ? kmBetween(near, c) : null }));
}

const plain = (s?: string | null) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Cities matching what was typed: name, other spellings (Ile-Ife, Oshogbo…) or state. */
export function filterCities(cities: Community[], text: string): Community[] {
  const q = plain(text);
  if (!q) return cities;
  const rank = (c: Community) => {
    const names = [plain(c.name), ...(c.aliases || "").split(",").map(plain)].filter(Boolean);
    if (names.some((n) => n === q)) return 0;
    if (names.some((n) => n.startsWith(q))) return 1;
    if (names.some((n) => n.includes(q))) return 2;
    return plain(c.region).startsWith(q) ? 3 : -1;
  };
  return cities.map((c) => ({ c, r: rank(c) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.c.name.localeCompare(b.c.name)).map((x) => x.c);
}

/** The cities closest to me. */
export async function getNearbyCommunities(me: Coords, force = false): Promise<Community[]> {
  const list = await listCities(me, force);
  return list.sort((a, b) => a.distance_km! - b.distance_km!).slice(0, 12);
}

// ---------------------------------------------------------------------------------------------
// Community RPCs
// ---------------------------------------------------------------------------------------------
/** Makes sure the community exists in the database and returns its id. */
export async function ensureCommunity(c: Community): Promise<string> {
  if (c.id) return c.id;
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("ensure_community", {
    p_key: c.key, p_name: c.name, p_tier: c.tier, p_lat: c.lat, p_lng: c.lng,
    p_place_id: c.place_id || null, p_address: c.address || null, p_city: c.city || null,
    p_region: c.region || null, p_country: c.country || null, p_country_code: c.country_code || null,
  });
  if (error) throw error;
  return data as string;
}

export async function getCommunity(id: string, near?: Coords | null): Promise<Community | null> {
  const { data, error } = await supabase.rpc("get_community", { p_id: id, p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
  if (error) throw error;
  return ((data || [])[0] as Community) || null;
}

export async function myCommunities(near?: Coords | null): Promise<Community[]> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("my_communities", { p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
  if (error) throw error;
  return (data || []) as Community[];
}

export async function joinCommunity(c: Community): Promise<{ id: string; member_count: number }> {
  const id = await ensureCommunity(c);
  const { data, error } = await supabase.rpc("join_community", { p_id: id });
  if (error) throw error;
  emitCommunitiesChanged();
  return { id, member_count: Number(data) || 0 };
}

/**
 * Posts that aren't for one city go to the nationwide "Nigeria" community (created on first use).
 * Posting there joins it quietly, so anyone can post about anything without picking a community.
 */
export const NIGERIA_COMMUNITY: Community = {
  key: "country-ng", name: "Nigeria", tier: "region", lat: 9.082, lng: 8.6753,
  country: "Nigeria", country_code: "NG", member_count: 0, post_count: 0, is_member: false,
} as Community;
let nigeriaId: string | null = null;
export async function ensureNigeriaCommunity(): Promise<string> {
  if (nigeriaId) return nigeriaId;
  const id = await ensureCommunity(NIGERIA_COMMUNITY);
  try { await supabase.rpc("join_community", { p_id: id }); } catch {}
  nigeriaId = id;
  return id;
}

/** Text typed in "What's on your mind?" → a title (first line) and the rest as details. */
export function splitPostText(text: string, hasMedia: boolean): { title: string; body: string } {
  const t = text.trim();
  if (!t) return { title: hasMedia ? "📷 Photo" : "", body: "" };
  const [first, ...rest] = t.split(/\n+/);
  if (first.length <= 150) return { title: first.length >= 3 ? first : `${first} 💬`, body: rest.join("\n").trim() };
  return { title: `${first.slice(0, 147).trimEnd()}…`, body: t };
}

export async function leaveCommunity(id: string): Promise<number> {
  const { data, error } = await supabase.rpc("leave_community", { p_id: id });
  if (error) throw error;
  emitCommunitiesChanged();
  return Number(data) || 0;
}

export async function setCommunityAlerts(id: string, on: boolean) {
  const { error } = await supabase.rpc("set_community_alerts", { p_id: id, p_on: on });
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------------------------
const normalizePost = (p: any): Post => ({ ...p, repost_count: p.repost_count || 0, reposted_by_me: !!p.reposted_by_me, media: Array.isArray(p.media) ? p.media : [] });

export async function loadFeed(opts: {
  mode: FeedMode; communityId?: string; userId?: string; category?: PostCategory | null;
  sort?: FeedSort; offset?: number; limit?: number; near?: Coords | null;
}): Promise<Post[]> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("community_feed", {
    p_mode: opts.mode,
    p_community: opts.communityId || null,
    p_user: opts.userId || null,
    p_category: opts.category || null,
    p_sort: opts.sort || (opts.mode === "other" ? "hot" : "new"),
    p_offset: opts.offset || 0,
    p_limit: opts.limit || 20,
    p_lat: opts.near?.lat ?? null,
    p_lng: opts.near?.lng ?? null,
  });
  if (error) throw error;
  return (data || []).map(normalizePost);
}

export async function getPost(id: string): Promise<Post | null> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("get_post", { p_id: id });
  if (error) throw error;
  const row = (data || [])[0];
  return row ? normalizePost(row) : null;
}

export type PostDraft = {
  communityId: string; category: PostCategory; tag: PostTag; title: string; body: string;
  media: PostMedia[]; commentsEnabled: boolean;
};

const cleanMedia = (m: PostMedia[]) =>
  m.map(({ type, url, path, width, height, duration }) => ({ type, url, path, width, height, duration }));

export async function createPost(d: PostDraft): Promise<string> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("create_post", {
    p_community: d.communityId, p_category: d.category, p_tag: d.tag, p_title: d.title.trim(),
    p_body: d.body.trim(), p_media: cleanMedia(d.media), p_comments_enabled: d.commentsEnabled,
  });
  if (error) throw error;
  emitCommunitiesChanged();
  return data as string;
}

export async function editPost(id: string, d: Omit<PostDraft, "communityId">, removedPaths: string[] = []) {
  const { error } = await supabase.rpc("edit_post", {
    p_id: id, p_category: d.category, p_tag: d.tag, p_title: d.title.trim(), p_body: d.body.trim(),
    p_media: cleanMedia(d.media), p_comments_enabled: d.commentsEnabled,
  });
  if (error) throw error;
  if (removedPaths.length) supabase.storage.from(MEDIA_BUCKET).remove(removedPaths).catch(() => {});
  const fresh = await getPost(id).catch(() => null);
  emitPostChanged(id, fresh || { title: d.title, body: d.body, category: d.category, tag: d.tag, media: d.media, comments_enabled: d.commentsEnabled, edited_at: new Date().toISOString() });
}

export async function deletePost(id: string) {
  const { data, error } = await supabase.rpc("delete_post", { p_id: id });
  if (error) throw error;
  const paths = ((data || []) as PostMedia[]).map((m) => m.path).filter(Boolean) as string[];
  if (paths.length) supabase.storage.from(MEDIA_BUCKET).remove(paths).catch(() => {});
  emitPostChanged(id, null);
  emitCommunitiesChanged();
}

export async function toggleLike(post: Post): Promise<{ liked: boolean; like_count: number }> {
  const { data, error } = await supabase.rpc("toggle_post_like", { p_id: post.id });
  if (error) throw error;
  const row = (data || [])[0] || { liked: !post.liked_by_me, like_count: post.like_count };
  emitPostChanged(post.id, { liked_by_me: row.liked, like_count: row.like_count });
  return row;
}

export async function toggleSave(post: Post): Promise<boolean> {
  const { data, error } = await supabase.rpc("toggle_save_post", { p_id: post.id });
  if (error) throw error;
  emitPostChanged(post.id, { saved_by_me: !!data });
  return !!data;
}

export async function recordShare(post: Post) {
  try {
    await supabase.rpc("record_post_share", { p_id: post.id });
    emitPostChanged(post.id, { share_count: post.share_count + 1 });
  } catch {}
}

// ---------------------------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------------------------
export async function loadComments(postId: string): Promise<PostComment[]> {
  const { data, error } = await supabase.rpc("post_comments", { p_post: postId });
  if (error) throw error;
  return (data || []) as PostComment[];
}

export async function addComment(postId: string, body: string, parentId?: string | null): Promise<string> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("add_comment", { p_post: postId, p_body: body.trim(), p_parent: parentId || null });
  if (error) throw error;
  return data as string;
}

export async function deleteComment(id: string) {
  const { error } = await supabase.rpc("delete_comment", { p_id: id });
  if (error) throw error;
}

/** New/removed comments on one post, live. Returns an unsubscribe function. */
export function subscribeToComments(postId: string, onChange: () => void) {
  const channel = supabase
    .channel(`post-comments-${postId}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "strom_comments", filter: `post_id=eq.${postId}` }, () => onChange())
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Posts by id, in the order asked for (used for reposts). */
export async function getPostsByIds(ids: string[]): Promise<Post[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.rpc("posts_by_ids", { p_ids: ids });
  if (error) throw error;
  const rows = (data || []).map(normalizePost) as Post[];
  return ids.map((id) => rows.find((p) => p.id === id)).filter(Boolean) as Post[];
}

// ---------------------------------------------------------------------------------------------
// Report / block / people
// ---------------------------------------------------------------------------------------------
export async function reportContent(opts: { postId?: string; commentId?: string; userId?: string; newsCommentId?: string; reason: ReportReason; details?: string }) {
  await ensureSupabaseSession();
  if (opts.newsCommentId) {
    const { error } = await supabase.rpc("report_news_comment", { p_comment: opts.newsCommentId, p_reason: opts.reason, p_details: opts.details || null });
    if (error) throw error;
    return;
  }
  const { error } = await supabase.rpc("report_content", {
    p_post: opts.postId || null, p_comment: opts.commentId || null, p_user: opts.userId || null,
    p_reason: opts.reason, p_details: opts.details || null,
  });
  if (error) throw error;
}

export async function blockUser(userId: string) {
  const { error } = await supabase.rpc("block_user", { p_user: userId });
  if (error) throw error;
  emitCommunitiesChanged();
}
export async function unblockUser(userId: string) {
  const { error } = await supabase.rpc("unblock_user", { p_user: userId });
  if (error) throw error;
  emitCommunitiesChanged();
}
export async function getBlockedUsers(): Promise<{ user_id: string; display_name: string; blocked_at: string }[]> {
  const { data, error } = await supabase.rpc("my_blocked_users");
  if (error) throw error;
  return data || [];
}

export async function getUserCard(userId: string): Promise<UserCard | null> {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc("strom_user_profile", { p_user: userId });
  if (error) throw error;
  return ((data || [])[0] as UserCard) || null;
}

// ---------------------------------------------------------------------------------------------
// Photos & videos
// ---------------------------------------------------------------------------------------------
export const MEDIA_BUCKET = "community-media";
export const MAX_IMAGES = 4;
export const MAX_VIDEO_SECONDS = 60;
export const MAX_FILE_MB = 25;

export type PickedAsset = {
  uri: string; type?: string | null; mimeType?: string | null; fileName?: string | null;
  width?: number; height?: number; fileSize?: number | null; duration?: number | null;
};

const extFor = (mime: string, uri: string) => {
  const fromUri = uri.split("?")[0].split(".").pop()?.toLowerCase();
  if (fromUri && fromUri.length <= 4) return fromUri === "jpeg" ? "jpg" : fromUri;
  if (mime.includes("png")) return "png";
  if (mime.includes("quicktime")) return "mov";
  if (mime.startsWith("video")) return "mp4";
  return "jpg";
};

/** Uploads one photo/video into my folder and returns what to attach to the post. */
export async function uploadMedia(a: PickedAsset): Promise<PostMedia> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  if (!me) throw new Error("not_authenticated");
  const isVideo = a.type === "video" || (a.mimeType || "").startsWith("video");
  const ext = extFor(a.mimeType || "", a.uri);
  const mime = a.mimeType || (isVideo ? (ext === "mov" ? "video/quicktime" : "video/mp4") : ext === "png" ? "image/png" : "image/jpeg");
  const path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bucket = supabase.storage.from(MEDIA_BUCKET);

  // React Native streams the file from disk with FormData; fall back to reading it into memory
  const form = new FormData();
  form.append("file", { uri: a.uri, name: `upload.${ext}`, type: mime } as any);
  let { error } = await bucket.upload(path, form as any, { contentType: mime, upsert: false });
  if (error) {
    const buf = await (await fetch(a.uri)).arrayBuffer();
    ({ error } = await bucket.upload(path, buf, { contentType: mime, upsert: true }));
  }
  if (error) throw error;
  const { data } = bucket.getPublicUrl(path);
  return {
    type: isVideo ? "video" : "image",
    url: data.publicUrl,
    path,
    width: a.width || undefined,
    height: a.height || undefined,
    duration: a.duration ? Math.round(a.duration > 1000 ? a.duration / 1000 : a.duration) : undefined,
  };
}

// ---------------------------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------------------------
export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
};

export const compactCount = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n || 0));

export const initialsOf = (name: string) =>
  (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export async function getUserStats(userId: string): Promise<UserStats | null> {
  const { data, error } = await supabase.rpc("strom_user_stats", { p_user: userId });
  if (error) throw error;
  return ((data || [])[0] as UserStats) || null;
}

// Links shared outside the app always go to strompulse.com, where people can get the app.
// The id rides along after "?" because the website only has a home page for now.
export const postLink = (id: string) => `https://strompulse.com/?post=${id}`;

/** Text used when sharing a post outside the app. */
export const shareTextFor = (p: Post) =>
  `${p.title}\n\n${(p.body || "").slice(0, 280)}${(p.body || "").length > 280 ? "…" : ""}\n\n— ${p.author_name} on Strompulse\nSee it and get the app: ${postLink(p.id)}`;

// ---------------------------------------------------------------------------------------------
// My community — the one community where I live right now. I can change it any time (e.g. when I
// relocate). Setting it also joins it, so I can post there and get its notifications.
// ---------------------------------------------------------------------------------------------
const HOME_COMMUNITY_KEY = "strompulse_home_community_v1";

export async function getHomeCommunity(): Promise<Community | null> {
  try {
    const me = await getMyUserId();
    const raw = await AsyncStorage.getItem(`${HOME_COMMUNITY_KEY}:${me || "anon"}`);
    const c = raw ? (JSON.parse(raw) as Community) : null;
    if (!c?.key) return null;
    // An estate or area picked before communities became cities only doesn't count any more
    const cities = await listCities().catch(() => [] as Community[]);
    if (!cities.length) return c;
    const city = cities.find((x) => x.key === c.key);
    if (!city) { AsyncStorage.removeItem(`${HOME_COMMUNITY_KEY}:${me || "anon"}`).catch(() => {}); return null; }
    return city;
  } catch {
    return null;
  }
}

export async function setHomeCommunity(c: Community): Promise<Community> {
  let saved: Community = { ...c };
  if (!c.is_member) {
    const { id, member_count } = await joinCommunity(c);
    saved = { ...saved, id, member_count, is_member: true };
  } else if (!c.id) {
    saved = { ...saved, id: await ensureCommunity(c) };
  }
  const me = await getMyUserId();
  await AsyncStorage.setItem(`${HOME_COMMUNITY_KEY}:${me || "anon"}`, JSON.stringify(saved));
  emitCommunitiesChanged();
  return saved;
}

/** Best guess for "where I live": the closest city. */
export function suggestHomeCommunity(nearby: Community[]): Community | null {
  // Communities are cities only
  const order: CommunityTier[] = ["city"];
  for (const t of order) {
    const list = nearby.filter((c) => c.tier === t).sort((a, b) => (a.distance_km ?? 99) - (b.distance_km ?? 99));
    if (list.length) return list[0];
  }
  return null;
}
