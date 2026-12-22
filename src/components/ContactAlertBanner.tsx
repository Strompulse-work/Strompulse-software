// src/components/ContactAlertBanner.tsx — big banner when one of my contacts needs me:
//   • red   — an SOS from someone who made me their emergency contact (last 2 hours)
//   • green — someone shared a journey with me (last 8 hours)
// It drops down when I open the app (and the moment the alert arrives while the app is open), the same way the
// red Strompulse News emergency banner does, until I open it or close it. Rendered once in App.tsx.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, Platform, StatusBar, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../config/supabase";
import { getMyIdentity, isAlertForMe } from "../utils/myIdentity";
import { timeAgo } from "../utils/communities";
import { cleanSosText } from "../utils/place";
import { READ_KEY, DISMISSED_KEY } from "../utils/notificationCenter";

const SEEN_KEY = "strompulse_contact_banners_seen_v1";
const SOS_HOURS = 2;
const JOURNEY_HOURS = 8;
// Not on top of the map that already shows this alert, or while typing
const HIDDEN_ON = new Set(["LiveTrackingScreen", "EmergencyMapScreen", "EmergencyDirectionScreen", "CreatePostScreen"]);

type Kind = "sos" | "journey";
type ContactAlert = {
  id: string; kind: Kind; senderId: string | null; senderName: string; message: string; at: string;
  lat?: number; lng?: number; groupName?: string | null; recipientNames: string[]; purpose?: string | null; place?: string | null;
};

const readList = async (key: string): Promise<string[]> => {
  try { return JSON.parse((await AsyncStorage.getItem(key)) || "[]"); } catch { return []; }
};

/** Turns an alerts row into a banner, or null when it isn't an SOS / journey start. */
const toBanner = (row: any): ContactAlert | null => {
  const type = String(row.type || "").toLowerCase();
  const title = String(row.title || "");
  const meta = row.data || row.metadata || row.payload || {};
  const message = String(row.message || "");
  let kind: Kind | null = null;
  if (meta.kind === "delay") kind = null;
  else if (type.includes("emergency") || /sos/i.test(title)) kind = "sos";
  else if (type.includes("journey") && !type.includes("journey_end") && !type.includes("arrived")) kind = "journey";
  if (!kind) return null;
  let senderName = meta.senderName || meta.sender_name || "";
  if (!senderName) {
    senderName = kind === "sos"
      ? title.replace(/^.*?(SOS alert from|SOS from)\s*/i, "").replace(/^🚨\s*/, "").trim()
      : title.replace(/ started a journey$/i, "").trim();
  }
  let lat = typeof meta.lat === "number" ? meta.lat : undefined;
  let lng = typeof meta.lng === "number" ? meta.lng : undefined;
  if (lat === undefined) {
    const m = message.match(/maps\.google\.com\/\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (m) { lat = parseFloat(m[1]); lng = parseFloat(m[2]); }
  }
  return {
    id: row.id, kind, senderId: row.user_id || meta.senderId || null, senderName: senderName || "Your contact",
    message: cleanSosText(message), at: row.created_at || new Date().toISOString(), lat, lng,
    groupName: meta.groupName || null, recipientNames: Array.isArray(meta.recipientNames) ? meta.recipientNames : [],
    purpose: meta.purpose || null, place: meta.place || null,
  };
};

/** Opened from its push notification → don't drop the banner for it afterwards. */
export async function markContactBannerSeen(id?: string | null) {
  if (!id) return;
  const seen = await readList(SEEN_KEY);
  if (!seen.includes(id)) await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seen].slice(0, 100))).catch(() => {});
}

const ContactAlertBanner = ({ navigationRef, currentRoute }: { navigationRef: any; currentRoute?: string }) => {
  const [item, setItem] = useState<ContactAlert | null>(null);
  const y = useRef(new Animated.Value(-420)).current;
  const lastCheck = useRef(0);

  const check = useCallback(async (force = false) => {
    if (!force && Date.now() - lastCheck.current < 20 * 1000) return;
    lastCheck.current = Date.now();
    try {
      const me = await getMyIdentity();
      if (!me.userId || !me.phoneKey) return;
      const since = new Date(Date.now() - JOURNEY_HOURS * 3600 * 1000).toISOString();
      const [{ data }, seen, read, dismissed] = await Promise.all([
        supabase.from("alerts").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(40),
        readList(SEEN_KEY), readList(READ_KEY), readList(DISMISSED_KEY),
      ]);
      const skip = new Set([...seen, ...read, ...dismissed]);
      const list = (data || [])
        .filter((r: any) => isAlertForMe(r, me) && !skip.has(r.id))
        .map(toBanner)
        .filter((b): b is ContactAlert => !!b && (b.kind === "journey" || Date.now() - new Date(b.at).getTime() < SOS_HOURS * 3600 * 1000));
      // An SOS always comes first
      const next = list.find((b) => b.kind === "sos") || list[0] || null;
      setItem((cur) => (cur && next && cur.id === next.id ? cur : next));
    } catch {}
  }, []);

  useEffect(() => {
    check(true);
    let channel: any = null;
    getMyIdentity().then((me) => {
      if (!me.userId) return;
      channel = supabase
        .channel(`contact-banner-${me.userId}-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "alerts" }, (payload) => {
          if (isAlertForMe(payload.new, me) && toBanner(payload.new)) check(true);
        })
        .subscribe();
    });
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    const timer = setInterval(() => { if (AppState.currentState === "active") check(); }, 2 * 60 * 1000);
    return () => { sub.remove(); clearInterval(timer); if (channel) supabase.removeChannel(channel); };
  }, [check]);

  const visible = !!item && !HIDDEN_ON.has(currentRoute || "");
  useEffect(() => {
    if (!visible) return;
    y.setValue(-420);
    Animated.spring(y, { toValue: 0, useNativeDriver: true, friction: 9, tension: 55 }).start();
  }, [visible, item?.id]);

  if (!item || !visible) return null;

  const markSeen = async () => {
    const id = item.id;
    setItem(null);
    const seen = await readList(SEEN_KEY);
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seen.filter((x) => x !== id)].slice(0, 100))).catch(() => {});
  };
  const close = async () => { await markSeen(); check(true); };
  const open = () => {
    if (!navigationRef?.isReady?.()) return;
    navigationRef.navigate("LiveTrackingScreen", {
      mode: item.kind,
      senderName: item.senderName,
      senderId: item.senderId,
      initialLat: item.lat,
      initialLng: item.lng,
      alertTime: item.at,
      alertMessage: item.message,
      groupName: item.groupName,
      recipientNames: item.recipientNames,
      purpose: item.purpose,
    });
    markSeen();
  };

  const sos = item.kind === "sos";
  const bg = sos ? "#C62828" : "#0E9F6E";
  const border = sos ? "#E35D5D" : "#3FD9A0";
  const soft = sos ? "#FFE1E1" : "#D9FBEE";
  const first = item.senderName.split(" ")[0];
  const top = Platform.OS === "ios" ? 54 : (StatusBar.currentHeight || 24) + 8;

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, elevation: 9999 }}>
      <Animated.View style={{ position: "absolute", top, left: 12, right: 12, transform: [{ translateY: y }] }}>
        <YStack
          accessibilityRole="alert"
          backgroundColor={bg} borderRadius={28} padding={20} borderWidth={1} borderColor={border}
          shadowColor="#000" shadowOpacity={0.35} shadowRadius={22} shadowOffset={{ width: 0, height: 10 }} elevation={18}
        >
          <XStack alignItems="center" gap={14}>
            <YStack width={60} height={60} borderRadius={30} backgroundColor="rgba(255,255,255,0.18)" justifyContent="center" alignItems="center">
              <Feather name={sos ? "alert-octagon" : "navigation"} size={30} color="#FFF" />
            </YStack>
            <YStack flex={1}>
              <TText fontFamily="Chirp-Heavy" fontSize={18} color="#FFF" letterSpacing={0.4} numberOfLines={1}>{sos ? "SOS ALERT" : "JOURNEY SHARED"}</TText>
              <TText fontFamily="Chirp-Bold" fontSize={13} color={soft} marginTop={2} numberOfLines={1}>
                {[item.place, timeAgo(item.at)].filter(Boolean).join(" · ")}
              </TText>
            </YStack>
            <TouchableOpacity onPress={close} accessibilityLabel="Close alert" hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} style={{ alignSelf: "flex-start" }}>
              <Feather name="x" size={24} color="#FFF" />
            </TouchableOpacity>
          </XStack>
          <TText fontFamily="Chirp-Heavy" fontSize={20} color="#FFF" lineHeight={27} marginTop={16} numberOfLines={2}>
            {sos ? `${item.senderName} needs help` : `${item.senderName} started a journey`}
          </TText>
          {!!item.message && (
            <TText fontFamily="Chirp-Medium" fontSize={14} color={soft} lineHeight={20} marginTop={6} numberOfLines={4}>
              {sos ? item.message : item.purpose ? `Going to: ${item.purpose}` : item.message}
            </TText>
          )}
          <TouchableOpacity activeOpacity={0.85} onPress={open} style={{ marginTop: 18 }}>
            <YStack height={50} borderRadius={25} backgroundColor="#FFFFFF" justifyContent="center" alignItems="center">
              <TText fontFamily="Chirp-Heavy" fontSize={15.5} color={bg}>{sos ? `See where ${first} is` : `Track ${first}'s journey`}</TText>
            </YStack>
          </TouchableOpacity>
        </YStack>
      </Animated.View>
    </View>
  );
};

export default ContactAlertBanner;
