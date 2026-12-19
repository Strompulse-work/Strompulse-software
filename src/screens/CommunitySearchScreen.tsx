// src/screens/CommunitySearchScreen.tsx — find a city community (Ibadan, Ife, Lagos, Abuja…)
// Params: { startOn?: "nearby" | "mine", pickHome?: boolean }
// pickHome: tapping a city makes it "My community" (where I live) and goes back.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBar, SafeAreaView, Platform, TouchableOpacity, TextInput, ActivityIndicator, Alert, SectionList, Keyboard } from "react-native";
import { ScrollSectionList } from "../components/ScrollList";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GradientFill } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import {
  Community, Coords, getMyCoords, listCities, filterCities, joinCommunity, communityErrorMessage, distanceLabel, compactCount,
  onCommunitiesChanged, setHomeCommunity,
} from "../utils/communities";
import { useCColors, GREEN, CommunityIcon, EmptyState } from "../components/community/ui";
import { SkeletonList } from "../components/Skeleton";
import { BackButton } from "../components/BackButton";

const CommunitySearchScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const pickHome = !!route.params?.pickHome;
  const [q, setQ] = useState("");
  const [view, setView] = useState<"all" | "mine">(route.params?.startOn === "mine" ? "mine" : "all");
  const [coords, setCoords] = useState<Coords | null>(null);
  const [cities, setCities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async (near: Coords | null) => {
    setError(null);
    try { setCities(await listCities(near)); } catch (e) { setError(communityErrorMessage(e)); } finally { setLoading(false); }
  }, []);

  // The list shows straight away; distances follow once the phone knows where it is
  useEffect(() => {
    load(null);
    getMyCoords(true).then((here) => { if (here) { setCoords(here); load(here); } });
  }, []);
  useEffect(() => onCommunitiesChanged(() => load(coords)), [coords]);

  const onJoin = async (comm: Community) => {
    setBusyKey(comm.key);
    try { await joinCommunity(comm); } catch (e) { Alert.alert("Couldn't join", communityErrorMessage(e)); } finally { setBusyKey(null); }
  };

  const chooseHome = (comm: Community) => {
    Keyboard.dismiss();
    Alert.alert("Set as my community?", `${comm.name} will be your community — the city where you live now. You'll join it and get its posts and alerts. You can change it any time.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Set as my community",
        onPress: async () => {
          setBusyKey(comm.key);
          try {
            await setHomeCommunity(comm);
            navigation.goBack();
          } catch (e) {
            Alert.alert("Couldn't set your community", communityErrorMessage(e));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  };

  const open = (comm: Community) => {
    if (pickHome) { chooseHome(comm); return; }
    Keyboard.dismiss();
    navigation.navigate("CommunityDetailScreen", { communityId: comm.id, community: comm, name: comm.name });
  };

  const searching = q.trim().length > 0;
  const sections = useMemo(() => {
    if (searching) return [{ title: "Cities", data: filterCities(cities, q) }];
    if (view === "mine") return [{ title: "Joined", data: cities.filter((x) => x.is_member) }];
    const near = coords ? [...cities].sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0)).slice(0, 5) : [];
    return [
      { title: "Closest to you", data: near },
      { title: "All cities", data: cities.filter((x) => !near.some((n) => n.key === x.key)) },
    ];
  }, [cities, q, view, coords]).filter((s) => s.data.length);

  const renderRow = ({ item: m }: { item: Community }) => (
    <TouchableOpacity onPress={() => open(m)} activeOpacity={0.8}>
      <XStack alignItems="center" backgroundColor={c.cardBg} borderRadius={18} borderWidth={1} borderColor={m.is_member ? GREEN : c.divider} padding={12} marginBottom={8} gap={12}>
        <CommunityIcon tier={m.tier} size={40} />
        <YStack flex={1}>
          <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text} numberOfLines={1}>{m.name}</TText>
          <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} numberOfLines={1}>
            {[m.region, `${compactCount(m.member_count)} member${m.member_count === 1 ? "" : "s"}`, distanceLabel(m.distance_km)].filter(Boolean).join(" · ")}
          </TText>
        </YStack>
        {pickHome ? (
          busyKey === m.key ? <ActivityIndicator size="small" color={GREEN} /> : <Feather name="chevron-right" size={18} color={c.sub} />
        ) : m.is_member ? (
          <XStack alignItems="center" gap={4} borderWidth={1} borderColor={GREEN} borderRadius={12} paddingHorizontal={10} paddingVertical={6}>
            <Feather name="check" size={12} color={GREEN} />
            <TText fontFamily="Chirp-Bold" fontSize={12} color={GREEN}>Joined</TText>
          </XStack>
        ) : (
          <TouchableOpacity onPress={() => onJoin(m)} disabled={!!busyKey}>
            <GXStack backgroundColor={GREEN} borderRadius={12} paddingHorizontal={16} paddingVertical={7} minWidth={64} justifyContent="center">
              {busyKey === m.key ? <ActivityIndicator size="small" color="#FFF" /> : <TText fontFamily="Chirp-Bold" fontSize={12} color="#FFF">Join</TText>}
            </GXStack>
          </TouchableOpacity>
        )}
      </XStack>
    </TouchableOpacity>
  );

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10} gap={10}>
          <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 4 }} />
          <XStack flex={1} alignItems="center" backgroundColor={c.cardBg} borderWidth={1.5} borderColor={GREEN} borderRadius={24} paddingHorizontal={14}>
            <Feather name="search" size={16} color={GREEN} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search a city or state…"
              placeholderTextColor={c.sub}
              returnKeyType="search"
              autoCorrect={false}
              style={{ flex: 1, paddingVertical: Platform.OS === "ios" ? 12 : 8, paddingHorizontal: 10, fontFamily: "Chirp-Medium", fontSize: 15, color: c.text }}
            />
            {!!q && <TouchableOpacity onPress={() => setQ("")}><Feather name="x-circle" size={16} color={c.sub} /></TouchableOpacity>}
          </XStack>
        </XStack>

        {pickHome ? (
          <YStack marginHorizontal={16} marginBottom={10} backgroundColor={c.greenSoft} borderRadius={18} padding={12}>
            <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>Choose my community</TText>
            <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginTop={2}>Pick the city where you live now.</TText>
          </YStack>
        ) : !searching && (
          <XStack marginHorizontal={16} backgroundColor={c.cardBg} borderRadius={14} borderWidth={1} borderColor={c.divider} padding={3} marginBottom={8}>
            {(["all", "mine"] as const).map((v) => (
              <TouchableOpacity key={v} style={{ flex: 1 }} onPress={() => setView(v)}>
                <YStack paddingVertical={8} borderRadius={11} alignItems="center" backgroundColor={view === v ? GREEN : "transparent"}>{view === v && <GradientFill radius={11} />}
                  <TText fontFamily="Chirp-Bold" fontSize={13} color={view === v ? "#FFF" : c.sub}>{v === "all" ? "Cities" : "My communities"}</TText>
                </YStack>
              </TouchableOpacity>
            ))}
          </XStack>
        )}

        {loading ? (
          <SkeletonList />
        ) : error && !cities.length ? (
          <EmptyState icon="wifi-off" title="Couldn't load cities" body={error} action="Try again" onAction={() => { setLoading(true); load(coords); }} />
        ) : (
          <ScrollSectionList
            sections={sections}
            keyExtractor={(m) => m.key}
            renderItem={renderRow}
            renderSectionHeader={({ section }) => (
              <TText fontFamily="Chirp-Bold" fontSize={11} color={c.sub} letterSpacing={1.4} marginTop={12} marginBottom={8} marginLeft={4}>{section.title.toUpperCase()}</TText>
            )}
            stickySectionHeadersEnabled={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator
            persistentScrollbar
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
            ListEmptyComponent={
              searching
                ? <EmptyState icon="map" title="No city found" body="Communities are cities, like Ibadan, Ife, Osogbo or Port Harcourt. Check the spelling or search by state." />
                : <EmptyState icon="users" title="You haven't joined any city" body="Join the city where you live, work or study to see and share its posts." />
            }
          />
        )}
      </SafeAreaView>
    </YStack>
  );
};

export default CommunitySearchScreen;
