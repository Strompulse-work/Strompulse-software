// src/utils/homePower.ts — which StromPulse device covers the home address pinned on the
// Electricity tab. Electricity notifications (outages / restorations) are only shown for that
// device: the app is used everywhere, but devices only exist in some areas, so nobody should get
// alerts about places they didn't choose. No pinned home → no electricity notifications.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEVICE_LOCATIONS } from "../constants/gridLocations";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";

export const HOME_LOCATION_KEY = "strompulse_default_location";

const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

/** Same rule as the Electricity tab: a chosen coverage area → that device; a typed address → the nearest device. */
export function homeDeviceIdFor(home: any): string | null {
  if (!home) return null;
  if (!home.isCustom && home.id && (DEVICE_LOCATIONS as any)[home.id]) return home.id;
  if (typeof home.lat !== "number" || typeof home.lng !== "number") return null;
  let best: string | null = null;
  let min = Infinity;
  Object.entries(DEVICE_LOCATIONS).forEach(([id, d]) => {
    const dist = km(home.lat, home.lng, d.lat, d.lng);
    if (dist < min) { min = dist; best = id; }
  });
  return best;
}

/** The pinned home address, or null. */
export async function getHomeLocation(): Promise<any | null> {
  try {
    const raw = await AsyncStorage.getItem(HOME_LOCATION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Device id for my pinned home, or null when no home address is pinned. */
export async function getHomeDeviceId(): Promise<string | null> {
  return homeDeviceIdFor(await getHomeLocation());
}

// ---------------------------------------------------------------------------------------------
// Push alerts for my home: the server needs to know which device covers my home, so it can send
// "Power outage at home" / "Power is back at home" (see supabase/home_power_alerts.sql and the
// power-watcher Edge Function).
// ---------------------------------------------------------------------------------------------
/** Saves (or refreshes) my home device on the server. Safe to call often; never throws. */
export async function syncHomePowerSubscription(home?: any): Promise<void> {
  try {
    const h = home === undefined ? await getHomeLocation() : home;
    const session = await ensureSupabaseSession();
    const userId = session?.user?.id;
    if (!userId) return;
    const deviceId = homeDeviceIdFor(h);
    if (!deviceId) {
      await supabase.from("home_power_subscriptions").delete().eq("user_id", userId);
      return;
    }
    const area = (DEVICE_LOCATIONS as any)[deviceId]?.name || deviceId;
    const { error } = await supabase.from("home_power_subscriptions").upsert({
      user_id: userId,
      device_id: deviceId,
      area_name: area,
      home_name: h?.name || h?.title || null,
      updated_at: new Date().toISOString(),
    });
    if (error) console.warn("[home power alerts]", error.message);
  } catch {}
}
