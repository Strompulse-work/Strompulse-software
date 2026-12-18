// src/utils/communities.ts
// StromPulse Communities — worldwide communities, posts, comments, media, safety tools.
// Database setup: communities_v1.sql. Place lookups use the same Google Places key as the rest of the app.
import { Platform } from "react-native";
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
  created_at: string;
  edited_at: string | null;
  liked_by_me: boolean;
  saved_by_me: boolean;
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

export type PlaceSuggestion = { placeId: string; title: string; subtitle: string; tier: CommunityTier };

export type UserCard = {
  user_id: string; display_name: string; member_since: string; post_count: number;
  community_count: number; blocked_by_me: boolean; is_me: boolean;
};

export type ReportReason = "off_topic" | "abusive" | "false_info" | "spam" | "violence" | "other";

// ---------------------------------------------------------------------------------------------
// Labels & colours
// ---------------------------------------------------------------------------------------------
export const TIER_LABEL: Record<CommunityTier, string> = {
  region: "State · Region",
  city: "City · LGA",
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
  { id: "off_topic", label: "Not about electricity, security or safety" },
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
  { icon: "target", title: "Stay on topic", body: "Communities are only for Electricity, Security and Safety. Power outages and restorations, voltage problems, billing and prepaid meters, crime alerts, suspicious activity, road and fire safety, emergencies and tips that keep people safe." },
  { icon: "slash", title: "No unrelated posts", body: "No adverts, politics, religion, entertainment, chain messages, jokes or selling. Unrelated posts are removed and repeated offenders lose access." },
  { icon: "heart", title: "Be respectful", body: "No insults, hate speech, threats, bullying or harassment of anyone — including staff of electricity companies, security agencies or other members." },
  { icon: "check-square", title: "Share what is true", body: "Only post what you have seen or confirmed. Say clearly when something is unconfirmed. False alarms put people in danger." },
  { icon: "eye-off", title: "Protect privacy", body: "Do not post people's phone numbers, home addresses, faces of victims or children, or accuse named people of crimes. Report crimes to the police." },
  { icon: "alert-triangle", title: "Use ⚠️ Alert responsibly", body: "Every post notifies the community's members, and Alerts are marked urgent. Use Alerts only for real situations happening now." },
  { icon: "phone-call", title: "Emergencies first", body: "In danger? Use the SOS button or call emergency services (112 in Nigeria) before posting." },
  { icon: "flag", title: "Report and block", body: "Use ••• on any post or comment to report it or block the person. Posts reported by several members are hidden automatically and reviewed by STROMPULSE." },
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
  if (/not_a_member/.test(msg)) return "Join this community first.";
  if (/inappropriate_content/.test(msg)) return "Your post contains words that aren't allowed in StromPulse communities. Please edit it.";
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
export const emitCommunitiesChanged = () => communityListeners.forEach((fn) => { try { fn(); } catch {} });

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
// Community keys — the same place found by GPS or by search ends up as the same community
// ---------------------------------------------------------------------------------------------
const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
};
export const slugify = (s?: string | null) => {
  const raw = String(s || "");
  const out = raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(state|province|region|county|local government area|lga|municipality)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return out || (raw.trim() ? `x${hash(raw.trim().toLowerCase())}` : "");
};
const makeKey = (cc: string | null | undefined, parent: string | null | undefined, name: string) =>
  [slugify(cc) || "xx", slugify(parent) || "_", slugify(name)].join(":");

// ---------------------------------------------------------------------------------------------
// Google Places (same key + app restrictions as the Security / Electricity screens)
// ---------------------------------------------------------------------------------------------
const GOOGLE_API_KEY = Platform.OS === "ios" ? "AIzaSyCeWigeIvMAGJ_X-qj8UqY6CoGTbzBSHfA" : "AIzaSyB76SNOlgP1dkPZXhlPPIU_650y45Cd1Mo";
const placesHeaders = (fieldMask?: string) => {
  const h: any = { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_API_KEY };
  if (fieldMask) h["X-Goog-FieldMask"] = fieldMask;
  if (Platform.OS === "ios") h["X-Ios-Bundle-Identifier"] = "com.strompulse.app";
  if (Platform.OS === "android") h["X-Android-Package"] = "com.strompulse.app";
  return h;
};

export const newSessionToken = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Which tier a Google place belongs to (null = too big, e.g. a country). */
export function tierFromTypes(types: string[] = []): CommunityTier | null {
  const t = new Set(types);
  if (t.has("country")) return null;
  if (t.has("administrative_area_level_1")) return "region";
  if (t.has("locality") || t.has("administrative_area_level_2") || t.has("administrative_area_level_3") || t.has("postal_town") || t.has("colloquial_area")) return "city";
  if ([...t].some((x) => x.startsWith("sublocality"))) return "district";
  if (t.has("neighborhood") || t.has("university") || t.has("housing_complex") || t.has("apartment_complex") || t.has("campground")) return "neighbourhood";
  if (t.has("route") || t.has("intersection") || t.has("street_address") || t.has("landmark") || t.has("tourist_attraction") ||
      t.has("park") || t.has("transit_station") || t.has("bus_station") || t.has("train_station") || t.has("airport") || t.has("market")) return "street";
  return "place";
}

/** Search any place worldwide (biased towards where the user is). */
export async function searchPlaces(input: string, near: Coords | null, sessionToken: string): Promise<PlaceSuggestion[]> {
  const q = input.trim();
  if (q.length < 2) return [];
  const body: any = { input: q, sessionToken };
  if (near) body.locationBias = { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 50000 } };
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", { method: "POST", headers: placesHeaders(), body: JSON.stringify(body) });
    const data = await res.json();
    if (data.error) {
      console.warn("[Communities search]", data.error.status, data.error.message);
      return [];
    }
    return (data.suggestions || [])
      .filter((s: any) => s.placePrediction)
      .map((s: any) => {
        const p = s.placePrediction;
        const tier = tierFromTypes(p.types || []);
        return tier
          ? {
              placeId: p.placeId,
              title: p.structuredFormat?.mainText?.text || p.text?.text || "",
              subtitle: p.structuredFormat?.secondaryText?.text || "",
              tier,
            }
          : null;
      })
      .filter(Boolean) as PlaceSuggestion[];
  } catch {
    return [];
  }
}

/** Turns a search result into a community (not saved until it's opened/joined). */
export async function resolvePlace(placeId: string, sessionToken?: string): Promise<Community | null> {
  try {
    const url = `https://places.googleapis.com/v1/places/${placeId}${sessionToken ? `?sessionToken=${sessionToken}` : ""}`;
    const res = await fetch(url, { headers: placesHeaders("id,displayName,formattedAddress,location,addressComponents,types") });
    const d = await res.json();
    if (!d?.location) return null;
    const comps: any[] = d.addressComponents || [];
    const find = (type: string, short = false) => {
      const c = comps.find((x) => (x.types || []).includes(type));
      return c ? (short ? c.shortText : c.longText) : null;
    };
    const tier = tierFromTypes(d.types || []) || "city";
    const name = d.displayName?.text || find("locality") || "Community";
    const cc = find("country", true);
    const region = find("administrative_area_level_1");
    const city = find("locality") || find("postal_town") || find("administrative_area_level_2") || region;
    const parent = tier === "city" || tier === "region" ? region : city;
    const key = tier === "place" ? `pl:${String(d.id || placeId).toLowerCase().replace(/[^a-z0-9_-]/g, "")}` : makeKey(cc, parent, name);
    return {
      key, name, tier, place_id: d.id || placeId,
      address: d.formattedAddress || null, city, region, country: find("country"), country_code: cc,
      lat: d.location.latitude, lng: d.location.longitude,
      member_count: 0, post_count: 0, is_member: false,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Communities near me
// ---------------------------------------------------------------------------------------------
const NEARBY_CACHE = "strompulse_nearby_communities_v1";
const TIER_PRIORITY: Record<CommunityTier, number> = { neighbourhood: 3.2, district: 3, city: 2.4, street: 1.6, place: 1.2, region: 0.6 };

const offsetPoint = (c: Coords, km: number, bearingDeg: number): Coords => {
  const b = (bearingDeg * Math.PI) / 180;
  return { lat: c.lat + (km / 111) * Math.cos(b), lng: c.lng + (km / (111 * Math.max(Math.cos((c.lat * Math.PI) / 180), 0.05))) * Math.sin(b) };
};

const reverse = async (p: Coords) => {
  try {
    const r = await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng });
    return r[0] || null;
  } catch {
    return null;
  }
};

/** Areas around me from the phone's own geocoder (free, works worldwide). */
async function areasAroundMe(me: Coords): Promise<Community[]> {
  const out = new Map<string, Community>();
  const add = (name: string | null | undefined, tier: CommunityTier, parent: string | null | undefined, at: Coords, r: any, approxKm: number) => {
    const n = (name || "").trim();
    if (n.length < 2 || /^\d/.test(n)) return;
    const key = makeKey(r.isoCountryCode, parent, n);
    if (out.has(key)) return;
    out.set(key, {
      key, name: n, tier, lat: at.lat, lng: at.lng,
      address: [r.city, r.region, r.country].filter(Boolean).filter((x: string) => x !== n).join(", ") || null,
      city: r.city || r.subregion || null, region: r.region || null, country: r.country || null,
      country_code: r.isoCountryCode || null, member_count: 0, post_count: 0, is_member: false, distance_km: approxKm,
    });
  };

  const here = await reverse(me);
  if (here) {
    add(here.district, "district", here.city || here.subregion, me, here, 0.5);
    if (here.street && here.street !== here.district) add(here.street, "street", here.city || here.subregion, me, here, 0.2);
    if (here.name && here.name !== here.street && here.name !== here.district && here.name !== here.city && !(here.street && here.name.includes(here.street))) {
      add(here.name, "place", here.city || here.subregion, me, here, 0.1);
    }
    add(here.city, "city", here.region, me, here, 2);
    if (here.subregion && here.subregion !== here.city) add(here.subregion, "city", here.region, me, here, 3);
  }

  // Neighbouring districts in a ring around me (a few at a time — phones throttle geocoding)
  const ring = [0, 60, 120, 180, 240, 300].map((deg) => offsetPoint(me, 3.5, deg));
  for (let i = 0; i < ring.length; i += 3) {
    const batch = await Promise.all(ring.slice(i, i + 3).map((p) => reverse(p).then((r) => ({ p, r }))));
    for (const { p, r } of batch) {
      if (!r) continue;
      add(r.district, "district", r.city || r.subregion, p, r, 3.5);
      if (r.subregion && r.subregion !== r.city) add(r.subregion, "city", r.region, p, r, 3.5);
      if (r.city) add(r.city, "city", r.region, p, r, 4);
    }
  }
  return [...out.values()];
}

/** Major communities near the user: existing ones (by members) + the areas they're in. */
export async function getNearbyCommunities(me: Coords, force = false): Promise<Community[]> {
  const cell = `${me.lat.toFixed(2)},${me.lng.toFixed(2)}`;
  let areas: Community[] | null = null;
  if (!force) {
    try {
      const cached = JSON.parse((await AsyncStorage.getItem(NEARBY_CACHE)) || "null");
      if (cached?.cell === cell && Date.now() - cached.at < 12 * 3600 * 1000) areas = cached.areas;
    } catch {}
  }
  if (!areas) {
    areas = await areasAroundMe(me);
    AsyncStorage.setItem(NEARBY_CACHE, JSON.stringify({ cell, at: Date.now(), areas })).catch(() => {});
  }

  let existing: Community[] = [];
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase.rpc("communities_near", { p_lat: me.lat, p_lng: me.lng, p_radius_km: 30, p_limit: 40 });
    if (error) throw error;
    existing = (data || []) as Community[];
  } catch {}

  const byKey = new Map<string, Community>();
  for (const a of areas) byKey.set(a.key, { ...a, distance_km: a.distance_km ?? kmBetween(me, a) });
  for (const c of existing) byKey.set(c.key, { ...(byKey.get(c.key) || {}), ...c }); // the saved community wins

  const score = (c: Community) =>
    Math.log10(1 + (c.member_count || 0)) * 2.2 + TIER_PRIORITY[c.tier] - Math.min(c.distance_km ?? 10, 30) * 0.15;
  return [...byKey.values()].sort((a, b) => score(b) - score(a)).slice(0, 25);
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

export async function searchSavedCommunities(q: string, near?: Coords | null): Promise<Community[]> {
  if (q.trim().length < 2) return [];
  try {
    const { data, error } = await supabase.rpc("search_communities", { p_q: q.trim(), p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
    if (error) throw error;
    return (data || []) as Community[];
  } catch {
    return [];
  }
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
const normalizePost = (p: any): Post => ({ ...p, media: Array.isArray(p.media) ? p.media : [] });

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

// ---------------------------------------------------------------------------------------------
// Report / block / people
// ---------------------------------------------------------------------------------------------
export async function reportContent(opts: { postId?: string; commentId?: string; userId?: string; reason: ReportReason; details?: string }) {
  await ensureSupabaseSession();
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

/** Text used when sharing a post outside the app. */
export const shareTextFor = (p: Post) =>
  `${p.title}\n\n${(p.body || "").slice(0, 280)}${(p.body || "").length > 280 ? "…" : ""}\n\n— ${p.author_name} in ${p.community_name} on StromPulse`;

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
    return c?.key ? c : null;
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

/** Best guess for "where I live": the closest estate/neighbourhood, else district, else city. */
export function suggestHomeCommunity(nearby: Community[]): Community | null {
  // Communities are cities only
  const order: CommunityTier[] = ["city"];
  for (const t of order) {
    const list = nearby.filter((c) => c.tier === t).sort((a, b) => (a.distance_km ?? 99) - (b.distance_km ?? 99));
    if (list.length) return list[0];
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Tiers on the Stromers tab
//  • Top tiers — what you can see and join first: Cities & LGAs, Districts & sub-localities,
//    Neighbourhoods / Estates / Campuses.
//  • Sub tiers — Streets, roads & landmarks, and Buildings & businesses — are listed inside
//    their upline (the area they sit in) once you've joined it.
// ---------------------------------------------------------------------------------------------
export const TOP_TIERS: CommunityTier[] = ["city", "district", "neighbourhood"];
export const SUB_TIERS: CommunityTier[] = ["street", "place"];
export const isTopTier = (t: CommunityTier) => TOP_TIERS.includes(t);
export const isSubTier = (t: CommunityTier) => SUB_TIERS.includes(t);

/** How far a street or building can be from an area's centre and still count as inside it. */
const UPLINE_RADIUS_KM: Partial<Record<CommunityTier, number>> = { neighbourhood: 2.5, district: 6, city: 20 };

/** The area (top tier) a street / building belongs to — the closest, most local one that contains it. */
export function uplineOf(child: Community, candidates: Community[]): Community | null {
  const order: CommunityTier[] = ["neighbourhood", "district", "city"];
  for (const t of order) {
    const r = UPLINE_RADIUS_KM[t]!;
    const best = candidates
      .filter((p) => p.tier === t && p.key !== child.key)
      .map((p) => ({ p, d: kmBetween(child, p) }))
      .filter((x) => x.d <= r)
      .sort((a, b) => a.d - b.d)[0];
    if (best) return best.p;
  }
  return null;
}

/** Streets, landmarks, buildings and businesses inside an area. */
export async function getSubCommunities(parent: Community, me?: Coords | null): Promise<Community[]> {
  const radius = UPLINE_RADIUS_KM[parent.tier] ?? 3;
  const byKey = new Map<string, Community>();
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase.rpc("communities_near", { p_lat: parent.lat, p_lng: parent.lng, p_radius_km: radius, p_limit: 60 });
    if (error) throw error;
    ((data || []) as Community[]).filter((c) => isSubTier(c.tier)).forEach((c) => byKey.set(c.key, c));
  } catch {}
  // The street / building I'm at right now, if I'm inside this area
  if (me && kmBetween(me, parent) <= radius) {
    try {
      const around = await getNearbyCommunities(me);
      around.filter((c) => isSubTier(c.tier) && !byKey.has(c.key)).forEach((c) => byKey.set(c.key, c));
    } catch {}
  }
  return [...byKey.values()].sort((a, b) =>
    Number(b.is_member) - Number(a.is_member) || (b.member_count || 0) - (a.member_count || 0) || kmBetween(parent, a) - kmBetween(parent, b));
}
