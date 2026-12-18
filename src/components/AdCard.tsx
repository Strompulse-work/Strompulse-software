// src/components/AdCard.tsx — "Sponsored" adverts managed from Supabase (table app_adverts), so new
// adverts reach users without an app update. Cached for 10 minutes; hidden if there are none.
import React, { useEffect, useState } from "react";
import { Image, Linking, TouchableOpacity } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import supabase from "../config/supabase";
import { GradientFill } from "./GreenGradient";
import { useCColors } from "./community/ui";

export type Advert = {
  id: string; title: string; body: string | null; image_url: string | null; link_url: string | null;
  cta: string | null; advertiser: string | null; placement: string; priority: number;
};

let cache: { at: number; list: Advert[] } | null = null;
const TTL = 10 * 60 * 1000;
const HIDDEN_KEY = "strompulse_hidden_ads";

export async function loadAdverts(placement: string): Promise<Advert[]> {
  if (!cache || Date.now() - cache.at > TTL) {
    try {
      const { data, error } = await supabase
        .from("app_adverts")
        .select("id, title, body, image_url, link_url, cta, advertiser, placement, priority")
        .order("priority", { ascending: false })
        .limit(20);
      if (error) throw error;
      cache = { at: Date.now(), list: (data || []) as Advert[] };
    } catch {
      cache = { at: Date.now(), list: cache?.list || [] };
    }
  }
  let hidden: string[] = [];
  try { hidden = JSON.parse((await AsyncStorage.getItem(HIDDEN_KEY)) || "[]"); } catch {}
  return cache.list.filter((a) => (a.placement === placement || a.placement === "all") && !hidden.includes(a.id));
}

export const useAdverts = (placement: string) => {
  const [ads, setAds] = useState<Advert[]>([]);
  useEffect(() => { loadAdverts(placement).then(setAds); }, [placement]);
  const hide = async (id: string) => {
    setAds((prev) => prev.filter((a) => a.id !== id));
    try {
      const hidden = JSON.parse((await AsyncStorage.getItem(HIDDEN_KEY)) || "[]");
      await AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden, id].slice(-50)));
    } catch {}
  };
  return { ads, hide };
};

export const AdCard = ({ ad, onHide }: { ad: Advert; onHide?: () => void }) => {
  const c = useCColors();
  const open = () => { if (ad.link_url) Linking.openURL(ad.link_url).catch(() => {}); };
  return (
    <YStack backgroundColor={c.cardBg} borderRadius={22} padding={14} marginBottom={12} {...c.shadow}>
      <XStack alignItems="center" justifyContent="space-between" marginBottom={8}>
        <XStack alignItems="center" gap={6}>
          <TText fontFamily="Chirp-Bold" fontSize={13} color={c.text}>{ad.advertiser || "Strompulse"}</TText>
          <YStack paddingHorizontal={7} paddingVertical={2} borderRadius={8} backgroundColor={c.soft}>
            <TText fontFamily="Chirp-Bold" fontSize={10} color={c.sub}>Sponsored</TText>
          </YStack>
        </XStack>
        {onHide && (
          <TouchableOpacity onPress={onHide} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Feather name="x" size={16} color={c.sub} />
          </TouchableOpacity>
        )}
      </XStack>
      <TouchableOpacity activeOpacity={0.9} onPress={open} disabled={!ad.link_url}>
        <TText fontFamily="Chirp-Heavy" fontSize={15.5} color={c.text} lineHeight={21}>{ad.title}</TText>
        {!!ad.body && <TText fontFamily="Chirp-Regular" fontSize={13.5} color={c.sub} lineHeight={19} marginTop={4}>{ad.body}</TText>}
        {!!ad.image_url && (
          <Image source={{ uri: ad.image_url }} style={{ width: "100%", height: 170, borderRadius: 16, marginTop: 10 }} resizeMode="cover" />
        )}
      </TouchableOpacity>
      {!!ad.link_url && (
        <TouchableOpacity onPress={open} activeOpacity={0.85} style={{ marginTop: 10, alignSelf: "flex-start" }}>
          <XStack height={36} paddingHorizontal={16} borderRadius={18} alignItems="center" overflow="hidden">
            <GradientFill radius={18} />
            <TText fontFamily="Chirp-Bold" fontSize={13} color="#FFF">{ad.cta || "Learn more"}</TText>
          </XStack>
        </TouchableOpacity>
      )}
    </YStack>
  );
};
