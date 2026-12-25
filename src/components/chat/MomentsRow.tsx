// src/components/chat/MomentsRow.tsx — STROMOMENTS at the top of Chats: a row of round photos with a green
// gradient ring for new moments (grey once seen). First circle is mine: tap to see mine, or + to add one.
import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, TouchableOpacity, Alert } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { F, useFresh } from "../../theme/fresh";
import { Avatar } from "../community/ui";
import { getMyUserId } from "../../utils/chat";
import {
  MomentGroup, loadMomentGroups, onMomentsChanged, subscribeToMoments, getHiddenMomentPeople, hideMomentsFrom, unhideMomentsFrom, HiddenMomentPerson,
} from "../../utils/moments";

const RING = ["#0A7F52", "#10BE7E", "#6EE7B7", "#C6F432"] as const; // Strompulse green → lime, like Instagram's pink → orange
const SIZE = 62;

const Ring = ({ seen, children }: { seen: boolean; children: React.ReactNode }) =>
  seen ? (
    <YStack width={SIZE + 8} height={SIZE + 8} borderRadius={(SIZE + 8) / 2} borderWidth={2} borderColor="#C9D3CF" justifyContent="center" alignItems="center">
      {children}
    </YStack>
  ) : (
    <LinearGradient colors={RING as any} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: SIZE + 8, height: SIZE + 8, borderRadius: (SIZE + 8) / 2, justifyContent: "center", alignItems: "center" }}>
      {children}
    </LinearGradient>
  );

const MomentsRow = ({ navigation, myName }: { navigation: any; myName?: string }) => {
  const T = useFresh();
  const [groups, setGroups] = useState<MomentGroup[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [hidden, setHidden] = useState<HiddenMomentPerson[]>([]);

  const load = useCallback(() => {
    loadMomentGroups().then(setGroups).catch(() => {});
    getHiddenMomentPeople().then(setHidden).catch(() => {});
  }, []);
  useEffect(() => { getMyUserId().then(setMe); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => onMomentsChanged(load), [load]);
  useEffect(() => subscribeToMoments(load), [load]);
  // Moments run out after 24 h: check again every few minutes
  useEffect(() => { const t = setInterval(load, 5 * 60 * 1000); return () => clearInterval(t); }, [load]);

  const mine = groups.find((g) => g.mine);
  const hiddenIds = new Set(hidden.map((h) => h.user_id));
  const others = groups.filter((g) => !g.mine && !hiddenIds.has(g.user_id));
  // Hold someone's circle → hide their moments
  const askHide = (g: MomentGroup) =>
    Alert.alert(`Hide ${g.name.split(" ")[0]}'s Stromoments?`, "You won't see their moments here. You can show them again any time.", [
      { text: "Cancel", style: "cancel" },
      { text: "Hide", style: "destructive", onPress: () => { hideMomentsFrom(g.user_id, g.name); } },
    ]);
  const manageHidden = () =>
    Alert.alert("Hidden Stromoments", "Tap someone to see their moments again.", [
      ...hidden.slice(0, 6).map((h) => ({ text: `Show ${h.name}`, onPress: () => { unhideMomentsFrom(h.user_id); } })),
      { text: "Close", style: "cancel" as const },
    ]);
  const open = (g: MomentGroup) => {
    const list = mine ? [mine, ...others] : others;
    navigation.navigate("MomentViewerScreen", { groups: list, start: Math.max(0, list.findIndex((x) => x.user_id === g.user_id)) });
  };
  const add = () => navigation.navigate("CreateMomentScreen");

  const Bubble = ({ g, label, onPress, onLongPress, plus }: { g?: MomentGroup; label: string; onPress: () => void; onLongPress?: () => void; plus?: boolean }) => (
    <TouchableOpacity onPress={onPress} onLongPress={onLongPress} delayLongPress={350} activeOpacity={0.8} style={{ alignItems: "center", width: SIZE + 14 }}>
      {g ? (
        <Ring seen={g.allSeen}>
          <YStack width={SIZE + 2} height={SIZE + 2} borderRadius={(SIZE + 2) / 2} backgroundColor={T.page} justifyContent="center" alignItems="center">
            <Avatar name={g.name} userId={g.user_id} size={SIZE - 4} />
          </YStack>
        </Ring>
      ) : (
        <YStack width={SIZE + 8} height={SIZE + 8} justifyContent="center" alignItems="center">
          <Avatar name={myName || "Me"} userId={me} size={SIZE - 4} />
        </YStack>
      )}
      {plus && (
        <TouchableOpacity onPress={add} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ position: "absolute", right: 4, top: SIZE - 18 }}>
          <YStack width={24} height={24} borderRadius={12} backgroundColor="#10BE7E" borderWidth={2.5} borderColor={T.page} justifyContent="center" alignItems="center">
            <Feather name="plus" size={13} color="#FFF" />
          </YStack>
        </TouchableOpacity>
      )}
      <TText fontFamily={g && !g.allSeen ? F.b : F.m} fontSize={11.5} color={T.ink} marginTop={5} numberOfLines={1} maxWidth={SIZE + 12}>{label}</TText>
    </TouchableOpacity>
  );

  return (
    <YStack marginBottom={10}>
      <XStack alignItems="baseline" justifyContent="space-between" paddingHorizontal={18} marginBottom={8}>
        <TText fontFamily={F.b} fontSize={15} color={T.ink}>Stromoments</TText>
        <TText fontFamily={F.r} fontSize={11.5} color={T.sub}>Gone after 24 hours</TText>
      </XStack>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }}>
        <Bubble g={mine} label={mine ? "My moment" : "Add moment"} onPress={mine ? () => open(mine) : add} plus />
        {others.map((g) => (
          <Bubble key={g.user_id} g={g} label={g.name.split(" ")[0]} onPress={() => open(g)} onLongPress={() => askHide(g)} />
        ))}
        {hidden.length > 0 && (
          <TouchableOpacity onPress={manageHidden} activeOpacity={0.8} style={{ alignItems: "center", width: SIZE + 14 }} accessibilityLabel="Hidden Stromoments">
            <YStack width={SIZE + 8} height={SIZE + 8} borderRadius={(SIZE + 8) / 2} borderWidth={1.5} borderStyle="dashed" borderColor={T.sub} justifyContent="center" alignItems="center">
              <Feather name="eye-off" size={20} color={T.sub} />
            </YStack>
            <TText fontFamily={F.m} fontSize={11.5} color={T.sub} marginTop={5}>Hidden ({hidden.length})</TText>
          </TouchableOpacity>
        )}
        {!others.length && (
          <YStack justifyContent="center" paddingLeft={8} maxWidth={220} height={SIZE + 8}>
            <TText fontFamily={F.r} fontSize={12} color={T.sub} lineHeight={17}>Moments from people you chat with show here.</TText>
          </YStack>
        )}
      </ScrollView>
    </YStack>
  );
};

export default MomentsRow;
