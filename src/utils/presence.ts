// src/utils/presence.ts — "online" and "last seen", like WhatsApp.
//   • While the app is open on screen, I'm in the shared Realtime presence channel → others see "online".
//   • When I leave the app my "last seen" time is saved (chat_profiles.last_seen_at, see supabase/strompulse_v3.sql),
//     so others see "last seen today at 11:40".
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { supabase } from "../config/supabase";

const CHANNEL = "strompulse-online";

let channel: ReturnType<typeof supabase.channel> | null = null;
let myId: string | null = null;
let online = new Set<string>();
const listeners = new Set<(ids: Set<string>) => void>();
const emit = () => listeners.forEach((fn) => { try { fn(online); } catch {} });

const touchLastSeen = () => {
  supabase.rpc("touch_last_seen").then(() => {}, () => {});
};

/** Starts sharing "online" for this account. Call once after sign-in. */
export function startPresence(userId: string) {
  if (channel && myId === userId) return;
  stopPresence();
  myId = userId;
  const ch = supabase.channel(CHANNEL, { config: { presence: { key: userId } } });
  channel = ch;
  ch.on("presence", { event: "sync" }, () => {
    online = new Set(Object.keys(ch.presenceState()));
    emit();
  }).subscribe((status) => {
    if (status === "SUBSCRIBED" && AppState.currentState === "active") ch.track({ at: Date.now() }).catch(() => {});
  });
  touchLastSeen();
  appSub = AppState.addEventListener("change", (s) => {
    if (!channel) return;
    if (s === "active") channel.track({ at: Date.now() }).catch(() => {});
    else channel.untrack().catch(() => {});
    touchLastSeen();
  });
}

let appSub: { remove: () => void } | null = null;

export function stopPresence() {
  appSub?.remove();
  appSub = null;
  if (channel) {
    touchLastSeen();
    channel.untrack().catch(() => {});
    supabase.removeChannel(channel);
  }
  channel = null;
  myId = null;
  online = new Set();
  emit();
}

/** Everyone who has Strompulse open right now. */
export function useOnlineUsers() {
  const [ids, setIds] = useState<Set<string>>(online);
  useEffect(() => {
    const fn = (s: Set<string>) => setIds(new Set(s));
    listeners.add(fn);
    setIds(new Set(online));
    return () => { listeners.delete(fn); };
  }, []);
  return ids;
}

export const isOnline = (userId?: string | null) => !!userId && online.has(userId);

/** When this person last had Strompulse open (null if unknown or hidden). */
export async function getLastSeen(userId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("last_seen_of", { p_ids: [userId] });
    if (error) return null;
    return (data || [])[0]?.last_seen_at || null;
  } catch {
    return null;
  }
}

export function useLastSeen(userId?: string | null, refreshKey?: any) {
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    getLastSeen(userId).then((v) => { if (alive) setAt(v); });
    return () => { alive = false; };
  }, [userId, refreshKey]);
  return at;
}

/** "last seen today at 11:40", "last seen yesterday at 21:05", "last seen 12 Dec at 08:30". */
export function lastSeenLabel(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (days <= 0) return `last seen today at ${time}`;
  if (days === 1) return `last seen yesterday at ${time}`;
  if (days < 7) return `last seen ${d.toLocaleDateString("en-GB", { weekday: "long" })} at ${time}`;
  return `last seen ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} at ${time}`;
}
