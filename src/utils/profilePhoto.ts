// src/utils/profilePhoto.ts — profile photos everyone can see.
// The photo picked in Edit profile / Settings used to stay on the phone only. Now it is uploaded to
// the public "avatars" bucket and its address saved in chat_profiles.avatar_url, so posts, comments
// and profiles show the photo instead of initials (see supabase/profile_photos.sql).
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyUserId } from "./chat";

const BUCKET = "avatars";
const PUBLISHED_KEY = "global_avatar_published"; // which local photo was last uploaded

// ---------------------------------------------------------------------------------------------
// My photo
// ---------------------------------------------------------------------------------------------
/** Uploads my photo (or removes it when `localUri` is null) so other people can see it. Never throws. */
export async function publishMyProfilePhoto(localUri: string | null): Promise<string | null> {
  try {
    await ensureSupabaseSession();
    const me = await getMyUserId();
    if (!me) return null;

    if (!localUri) {
      await supabase.from("chat_profiles").update({ avatar_url: null, updated_at: new Date().toISOString() }).eq("user_id", me);
      await AsyncStorage.removeItem(PUBLISHED_KEY);
      cache.set(me, { url: null, at: Date.now() });
      return null;
    }

    let url = localUri;
    if (!/^https?:\/\//.test(localUri)) {
      const ext = (localUri.split("?")[0].split(".").pop() || "jpg").toLowerCase().replace("jpeg", "jpg");
      const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      const path = `${me}/avatar-${Date.now()}.${ext.length <= 4 ? ext : "jpg"}`;
      const bucket = supabase.storage.from(BUCKET);
      const form = new FormData();
      form.append("file", { uri: localUri, name: `avatar.${ext}`, type } as any);
      let { error } = await bucket.upload(path, form as any, { contentType: type, upsert: true });
      if (error) {
        const buf = await (await fetch(localUri)).arrayBuffer();
        ({ error } = await bucket.upload(path, buf, { contentType: type, upsert: true }));
      }
      if (error) throw error;
      url = bucket.getPublicUrl(path).data.publicUrl;
    }

    // Update my profile row; create it if I don't have one yet
    const now = new Date().toISOString();
    const { data: updated, error: upErr } = await supabase.from("chat_profiles").update({ avatar_url: url, updated_at: now }).eq("user_id", me).select("user_id");
    if (upErr) throw upErr;
    if (!updated?.length) {
      const name = (await AsyncStorage.getItem("global_name")) || "Stromer";
      const { error } = await supabase.from("chat_profiles").insert({ user_id: me, display_name: name, avatar_url: url, updated_at: now });
      if (error) throw error;
    }
    await AsyncStorage.setItem(PUBLISHED_KEY, localUri);
    cache.set(me, { url, at: Date.now() });
    return url;
  } catch (e) {
    console.warn("[profile photo]", (e as any)?.message || e);
    return null;
  }
}

/** On sign-in: uploads a photo that was picked before this feature existed (once). */
export async function publishSavedProfilePhotoIfNeeded() {
  try {
    const local = await AsyncStorage.getItem("global_avatar");
    if (!local) return;
    if ((await AsyncStorage.getItem(PUBLISHED_KEY)) === local) return;
    await publishMyProfilePhoto(local);
  } catch {}
}

// ---------------------------------------------------------------------------------------------
// Other people's photos (batched + cached)
// ---------------------------------------------------------------------------------------------
const TTL_MS = 10 * 60 * 1000;
const NO_PHOTO_TTL_MS = 2 * 60 * 1000;
const cache = new Map<string, { url: string | null; at: number }>();
// Photos found earlier are kept on the phone, so they show straight away after the app restarts
const SAVED_KEY = "profile_photo_cache_v1";
AsyncStorage.getItem(SAVED_KEY).then((raw) => {
  if (!raw) return;
  try {
    Object.entries(JSON.parse(raw) as Record<string, string>).forEach(([id, url]) => {
      if (!cache.has(id)) cache.set(id, { url, at: 0 });
    });
  } catch {}
}).catch(() => {});
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const saveCache = () => {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const out: Record<string, string> = {};
    [...cache.entries()].filter(([, v]) => v.url).slice(-300).forEach(([id, v]) => { out[id] = v.url!; });
    AsyncStorage.setItem(SAVED_KEY, JSON.stringify(out)).catch(() => {});
  }, 1500);
};
const waiting = new Map<string, ((url: string | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

const flush = async () => {
  timer = null;
  const ids = [...waiting.keys()];
  const cbs = new Map(waiting);
  waiting.clear();
  let found = new Map<string, string>();
  let ok = false;
  try {
    const { data, error } = await supabase.rpc("profile_photos", { p_ids: ids });
    if (!error) {
      ok = true;
      found = new Map((data || []).map((r: any) => [r.user_id, r.avatar_url]));
    }
  } catch {}
  ids.forEach((id) => {
    // A failed lookup (bad network) keeps the photo we already had instead of flashing the initials
    const url = ok ? found.get(id) || null : cache.get(id)?.url ?? null;
    cache.set(id, { url, at: Date.now() });
    (cbs.get(id) || []).forEach((cb) => cb(url));
  });
  saveCache();
};

/** Photo address for a user (null = no photo). Many calls in the same moment become one request. */
export function getProfilePhoto(userId: string): Promise<string | null> {
  const hit = cache.get(userId);
  // "no photo" is re-checked sooner, so a photo someone just set shows up quickly
  if (hit && Date.now() - hit.at < (hit.url ? TTL_MS : NO_PHOTO_TTL_MS)) return Promise.resolve(hit.url);
  return new Promise((resolve) => {
    waiting.set(userId, [...(waiting.get(userId) || []), resolve]);
    if (!timer) timer = setTimeout(flush, 60);
  });
}

/** React hook: the user's photo, or null while loading / when they have none. */
export function useProfilePhoto(userId?: string | null) {
  const [url, setUrl] = useState<string | null>(() => (userId ? cache.get(userId)?.url ?? null : null));
  useEffect(() => {
    if (!userId) { setUrl(null); return; }
    let alive = true;
    const known = cache.get(userId)?.url ?? null;
    if (known) setUrl(known);
    getProfilePhoto(userId).then((u) => { if (alive) setUrl((prev) => (prev === u ? prev : u)); });
    return () => { alive = false; };
  }, [userId]);
  return url;
}
