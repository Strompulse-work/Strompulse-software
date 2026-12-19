// src/components/EmergencyBanner.tsx — big red banner for a major emergency in Nigeria
// (fire, explosion, flood, building collapse, disease outbreak, attack, crash).
//   • tapping the emergency push notification always opens the app with this banner
//   • it also shows when someone enters the app within 12 hours, until they read or close it
// The pushes come from the strompulse-news Edge Function. Rendered once in App.tsx.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, Platform, StatusBar, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { loadEmergencies, getNewsByIds } from "../utils/news";
import { timeAgo } from "../utils/communities";
import { EmergencyAlert, onEmergencyAlert } from "../utils/emergencyAlert";

const SHOW_FOR_HOURS = 12;
const CHECK_EVERY_MS = 5 * 60 * 1000;
const SEEN_KEY = "strompulse_emergencies_seen_v1";
// Never cover someone's own emergency, a chat or something they're writing (unless they tapped the push)
const HIDDEN_ON = new Set(["LiveTrackingScreen", "EmergencyMapScreen", "EmergencyDirectionScreen", "ChatScreen", "CreatePostScreen", "NewsDetailScreen"]);

const KIND: Record<string, { label: string; icon: any }> = {
  fire: { label: "FIRE OUTBREAK", icon: "alert-triangle" },
  explosion: { label: "EXPLOSION", icon: "alert-triangle" },
  flood: { label: "FLOOD", icon: "cloud-rain" },
  collapse: { label: "BUILDING COLLAPSE", icon: "alert-triangle" },
  outbreak: { label: "DISEASE OUTBREAK", icon: "activity" },
  attack: { label: "SECURITY ALERT", icon: "alert-octagon" },
  crash: { label: "MAJOR ACCIDENT", icon: "alert-triangle" },
};

const readSeen = async (): Promise<string[]> => {
  try { return JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) || "[]"); } catch { return []; }
};

const EmergencyBanner = ({ navigationRef, currentRoute }: { navigationRef: any; currentRoute?: string }) => {
  const [item, setItem] = useState<EmergencyAlert | null>(null);
  const y = useRef(new Animated.Value(-420)).current;
  const lastCheck = useRef(0);
  const tapped = useRef(false); // showing because they tapped the push: a background check must not replace it

  const check = useCallback(async (force = false) => {
    if (!force && Date.now() - lastCheck.current < 30 * 1000) return;
    lastCheck.current = Date.now();
    const [list, seen] = await Promise.all([loadEmergencies(SHOW_FOR_HOURS), readSeen()]);
    if (tapped.current) return;
    const next = list.find((n) => !seen.includes(n.id));
    setItem(next ? { newsId: next.id, title: next.title, kind: next.emergency_kind, place: next.emergency_place, at: next.published_at, news: next } : null);
  }, []);

  useEffect(() => {
    // The push itself already says what happened, so the banner shows at once, even on a slow connection
    const off = onEmergencyAlert((a) => {
      if (!a.tapped) { check(true); return; }
      tapped.current = true;
      setItem(a);
      getNewsByIds([a.newsId]).then(([n]) => {
        if (n) setItem((cur) => (cur?.newsId === n.id ? { ...cur, title: n.title, kind: n.emergency_kind, place: n.emergency_place, at: n.published_at, news: n } : cur));
      }).catch(() => {});
    });
    check();
    const timer = setInterval(() => { if (AppState.currentState === "active") check(); }, CHECK_EVERY_MS);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    return () => { off(); clearInterval(timer); sub.remove(); };
  }, [check]);

  const visible = !!item && (!!item.tapped || !HIDDEN_ON.has(currentRoute || ""));
  useEffect(() => {
    if (!visible) return;
    y.setValue(-420);
    Animated.spring(y, { toValue: 0, useNativeDriver: true, friction: 9, tension: 55 }).start();
  }, [visible, item?.newsId]);

  if (!item || !visible) return null;

  const close = async () => {
    const id = item.newsId;
    tapped.current = false;
    setItem(null);
    const seen = await readSeen();
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seen.filter((x) => x !== id)].slice(0, 60))).catch(() => {});
    check(true); // another one waiting?
  };
  const open = () => {
    if (!navigationRef?.isReady?.()) return;
    navigationRef.navigate("NewsDetailScreen", { newsId: item.newsId, news: item.news });
    close();
  };

  const top = Platform.OS === "ios" ? 54 : (StatusBar.currentHeight || 24) + 8;
  const kind = KIND[item.kind || ""] || { label: "EMERGENCY", icon: "alert-triangle" };

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 9998, elevation: 9998 }}>
      <Animated.View style={{ position: "absolute", top, left: 12, right: 12, transform: [{ translateY: y }] }}>
        <YStack
          accessibilityRole="alert"
          backgroundColor="#C62828" borderRadius={28} padding={20} borderWidth={1} borderColor="#E35D5D"
          shadowColor="#000" shadowOpacity={0.35} shadowRadius={22} shadowOffset={{ width: 0, height: 10 }} elevation={18}
        >
          <XStack alignItems="center" gap={14}>
            <YStack width={60} height={60} borderRadius={30} backgroundColor="rgba(255,255,255,0.18)" justifyContent="center" alignItems="center">
              <Feather name={kind.icon} size={30} color="#FFF" />
            </YStack>
            <YStack flex={1}>
              <TText fontFamily="Chirp-Heavy" fontSize={18} color="#FFF" letterSpacing={0.4} numberOfLines={2}>{kind.label}</TText>
              <TText fontFamily="Chirp-Bold" fontSize={13} color="#FFE1E1" marginTop={2} numberOfLines={1}>
                {[item.place, item.at ? timeAgo(item.at) : null].filter(Boolean).join(" · ") || "Nigeria"}
              </TText>
            </YStack>
            <TouchableOpacity onPress={close} accessibilityLabel="Close alert" hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} style={{ alignSelf: "flex-start" }}>
              <Feather name="x" size={24} color="#FFF" />
            </TouchableOpacity>
          </XStack>
          <TText fontFamily="Chirp-Heavy" fontSize={20} color="#FFF" lineHeight={27} numberOfLines={5} marginTop={16}>{item.title}</TText>
          <TouchableOpacity activeOpacity={0.85} onPress={open} style={{ marginTop: 18 }}>
            <YStack height={50} borderRadius={25} backgroundColor="#FFFFFF" justifyContent="center" alignItems="center">
              <TText fontFamily="Chirp-Heavy" fontSize={15.5} color="#C62828">Read full story</TText>
            </YStack>
          </TouchableOpacity>
        </YStack>
      </Animated.View>
    </View>
  );
};

export default EmergencyBanner;
