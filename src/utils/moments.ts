// src/utils/moments.ts — STROMOMENTS: pictures, videos (up to 20 s) and text moments shown at the top of Chats, gone after 24 hours.
// Seen by people I share a direct or group chat with. Tables + storage: supabase/strompulse_v5.sql.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyUserId } from "./chat";

export const MOMENT_MAX_SECONDS = 20;
export const MOMENT_MAX_MB = 30;
export const MOMENT_PHOTO_SECONDS = 5;

export type Moment = {
  id: string;
  user_id: string;
  author_name: string;
  avatar_url: string | null;
  media_type: "image" | "video" | "text";
  media_url: string;
  bg_color?: string | null;   // text moments: background colour
  font?: string | null;       // text moments: one of MOMENT_FONTS keys
  caption: string | null;
  duration: number | null;
  created_at: string;
  expires_at: string;
  seen_by_me: boolean;
  view_count: number;
};

/** One person's moments, oldest first (like WhatsApp). */
export type MomentGroup = { user_id: string; name: string; avatar_url: string | null; moments: Moment[]; allSeen: boolean; mine: boolean; latest: string };

const BUCKET = "moments";

// ---------- text moments (like WhatsApp text status) ----------
export const MOMENT_TEXT_MAX = 300;
export const MOMENT_BACKGROUNDS = ["#0A7F52", "#10BE7E", "#1F4D2B", "#2563EB", "#7C3AED", "#DB2777", "#E11D48", "#EA580C", "#CA8A04", "#0F766E", "#334155", "#111827"];
export const MOMENT_FONTS: { key: string; family: string; label: string }[] = [
  { key: "clean", family: "DMSans_700Bold", label: "Clean" },
  { key: "title", family: "SoraTitle-Bold", label: "Title" },
  { key: "serif", family: Platform.OS === "ios" ? "Georgia" : "serif", label: "Classic" },
  { key: "mono", family: Platform.OS === "ios" ? "Courier New" : "monospace", label: "Typewriter" },
  { key: "light", family: "DMSans_400Regular", label: "Light" },
];
export const momentFontFamily = (key?: string | null) => (MOMENT_FONTS.find((f) => f.key === key) || MOMENT_FONTS[0]).family;
/** How long a text moment stays on screen: longer text, a little longer. */
export const textMomentSeconds = (text?: string | null) => Math.min(10, 5 + Math.floor(String(text || "").length / 60));

// ---------- people whose Stromoments I've hidden (kept on this phone) ----------
const HIDDEN_KEY = "strompulse_hidden_moment_people_v1";
const hiddenKey = async () => `${HIDDEN_KEY}:${(await getMyUserId()) || "anon"}`;
export type HiddenMomentPerson = { user_id: string; name: string };
export async function getHiddenMomentPeople(): Promise<HiddenMomentPerson[]> {
  try { return JSON.parse((await AsyncStorage.getItem(await hiddenKey())) || "[]"); } catch { return []; }
}
export async function hideMomentsFrom(userId: string, name: string) {
  const list = (await getHiddenMomentPeople()).filter((p) => p.user_id !== userId);
  list.push({ user_id: userId, name });
  await AsyncStorage.setItem(await hiddenKey(), JSON.stringify(list));
  changed();
}
export async function unhideMomentsFrom(userId: string) {
  const list = (await getHiddenMomentPeople()).filter((p) => p.user_id !== userId);
  await AsyncStorage.setItem(await hiddenKey(), JSON.stringify(list));
  changed();
}

// ---------- live updates (posting, seeing, deleting) ----------
const listeners = new Set<() => void>();
export const onMomentsChanged = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const changed = () => listeners.forEach((fn) => { try { fn(); } catch {} });

/** Me first, then people with something new, newest first; people I've fully seen go last. */
export async function loadMomentGroups(): Promise<MomentGroup[]> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  const { data, error } = await supabase.rpc("moment_feed");
  if (error) throw error;
  const by = new Map<string, MomentGroup>();
  (data || []).forEach((r: any) => {
    const m: Moment = { ...r, view_count: Number(r.view_count || 0), seen_by_me: !!r.seen_by_me };
    const g = by.get(m.user_id) || { user_id: m.user_id, name: m.author_name, avatar_url: m.avatar_url, moments: [], allSeen: true, mine: m.user_id === me, latest: m.created_at };
    g.moments.push(m);
    if (!m.seen_by_me) g.allSeen = false;
    if (m.created_at > g.latest) g.latest = m.created_at;
    by.set(m.user_id, g);
  });
  const groups = [...by.values()];
  groups.forEach((g) => g.moments.sort((a, b) => a.created_at.localeCompare(b.created_at)));
  return groups.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(a.allSeen) - Number(b.allSeen) || b.latest.localeCompare(a.latest));
}

/** Uploads a picture or a video (≤ 20 s) as my moment. */
export async function postMoment(a: { uri: string; type: "image" | "video"; mimeType?: string | null; duration?: number | null; caption?: string }): Promise<void> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  if (!me) throw new Error("not_authenticated");
  const fromUri = a.uri.split("?")[0].split(".").pop()?.toLowerCase() || "";
  const ext = a.type === "video" ? (fromUri === "mov" ? "mov" : "mp4") : fromUri === "png" ? "png" : fromUri === "heic" ? "heic" : "jpg";
  const mime = a.mimeType || (a.type === "video" ? (ext === "mov" ? "video/quicktime" : "video/mp4") : ext === "png" ? "image/png" : "image/jpeg");
  const path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bucket = supabase.storage.from(BUCKET);
  const form = new FormData();
  form.append("file", { uri: a.uri, name: `moment.${ext}`, type: mime } as any);
  let { error } = await bucket.upload(path, form as any, { contentType: mime, upsert: false });
  if (error) {
    const buf = await (await fetch(a.uri)).arrayBuffer();
    ({ error } = await bucket.upload(path, buf, { contentType: mime, upsert: true }));
  }
  if (error) throw error;
  const dur = a.duration ? (a.duration > 1000 ? a.duration / 1000 : a.duration) : null;
  const name = (await AsyncStorage.getItem("global_name")) || "Stromer";
  const { error: insErr } = await supabase.from("strom_moments").insert({
    user_id: me, author_name: name, media_type: a.type, media_url: bucket.getPublicUrl(path).data.publicUrl,
    caption: a.caption?.trim().slice(0, 300) || null, duration: dur ? Math.min(dur, MOMENT_MAX_SECONDS) : null,
  });
  if (insErr) throw insErr;
  changed();
}

/** Posts a text moment: words on a coloured background. */
export async function postTextMoment(a: { text: string; bg: string; font: string }): Promise<void> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  if (!me) throw new Error("not_authenticated");
  const text = a.text.trim().slice(0, MOMENT_TEXT_MAX);
  if (!text) throw new Error("empty");
  const name = (await AsyncStorage.getItem("global_name")) || "Stromer";
  const { error } = await supabase.from("strom_moments").insert({
    user_id: me, author_name: name, media_type: "text", media_url: "", caption: text, bg_color: a.bg, font: a.font, duration: null,
  });
  if (error) throw error;
  changed();
}

export async function markMomentSeen(m: Moment) {
  if (m.seen_by_me) return;
  m.seen_by_me = true;
  try {
    const me = await getMyUserId();
    const { error } = await supabase.from("strom_moment_views").insert({ moment_id: m.id, viewer_id: me });
    if (error && !/duplicate/i.test(error.message)) return;
    changed();
  } catch {}
}

export async function deleteMoment(m: Moment) {
  const { error } = await supabase.from("strom_moments").delete().eq("id", m.id);
  if (error) throw error;
  changed();
}

export type MomentViewer = { user_id: string; name: string; avatar_url: string | null; viewed_at: string };
export async function loadMomentViewers(id: string): Promise<MomentViewer[]> {
  const { data, error } = await supabase.rpc("moment_viewers", { p_moment: id });
  if (error) throw error;
  return data || [];
}

/** Live: someone posted or removed a moment. */
export function subscribeToMoments(onChange: () => void) {
  const ch = supabase
    .channel(`strom-moments-${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "strom_moments" }, () => onChange())
    .subscribe();
  return () => { supabase.removeChannel(ch); };
}

export function momentErrorMessage(e: any): string {
  const msg = String(e?.message || e || "");
  if (/media_type_check|bg_color|font/i.test(msg)) return "Text moments aren't switched on yet. Please try again later.";
  if (/moment_feed|strom_moment|schema cache|does not exist/i.test(msg)) return "Stromoments isn't switched on yet. Please try again later.";
  if (/network|fetch|timeout/i.test(msg)) return "Check your internet connection and try again.";
  if (/payload too large|exceeded|size/i.test(msg)) return `That file is too big. Moments can be up to ${MOMENT_MAX_MB} MB.`;
  return "Something went wrong. Please try again.";
}
