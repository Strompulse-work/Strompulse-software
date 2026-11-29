// src/screens/CommunitySearchScreen.tsx — find communities near you or anywhere in the world
// Params: { startOn?: "nearby" | "mine", pickHome?: boolean }
// pickHome: tapping a community makes it "My community" (where I live) and goes back.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, TouchableOpacity, TextInput, ActivityIndicator, Alert, ScrollView, SectionList, Keyboard,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack, GradientFill } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import {
  Community, CommunityTier, Coords, PlaceSuggestion, getMyCoords, getNearbyCommunities, myCommunities, searchSavedCommunities,
  searchPlaces, resolvePlace, joinCommunity, newSessionToken, communityErrorMessage, distanceLabel, compactCount, TIER_LABEL,
  onCommunitiesChanged, setHomeCommunity, isTopTier, isSubTier, uplineOf,
} from "../utils/communities";
import { useCColors, GREEN, CommunityIcon, Chip, EmptyState } from "../components/community/ui";

// Only the three top tiers are searchable and joinable here. Streets, landmarks, buildings and
// businesses are listed inside their area (city, district or estate) once you've joined it.
type TierFilter = "all" | "city" | "district" | "neighbourhood";
const TIER_FILTERS: { id: TierFilter; label: string; tiers: CommunityTier[] }[] = [
  { id: "all", label: "All", tiers: ["city", "district", "neighbourhood"] },
  { id: "city", label: "Major Cities & LGAs", tiers: ["city"] },
  { id: "district", label: "Districts & Sub-localities", tiers: ["district"] },
  { id: "neighbourhood", label: "Neighbourhoods, Estates & Campuses", tiers: ["neighbourhood"] },
];

type Row = { kind: "community"; c: Community; child?: boolean } | { kind: "place"; p: PlaceSuggestion };

const CommunitySearchScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const [q, setQ] = useState("");
  const [view, setView] = useState<"nearby" | "mine">(route.params?.startOn === "mine" ? "mine" : "nearby");
  const [tier, setTier] = useState<TierFilter>("all");
  const [coords, setCoords] = useState<Coords | null>(null);
  const [nearby, setNearby] = useState<Community[]>([]);
  const [mine, setMine] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<Community[]>([]);
  const [places, setPlaces] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const session = useRef(newSessionToken());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      const here = await getMyCoords(true);
      setCoords(here);
      const [n, m] = await Promise.all([
        here ? getNearbyCommunities(here).catch(() => []) : Promise.resolve([]),
        myCommunities(here).catch(() => []),
      ]);
      setNearby(n as Community[]);
      setMine(m as Community[]);
      setLoading(false);
    })();
  }, []);

  useEffect(() => onCommunitiesChanged(() => { myCommunities(coords).then(setMine).catch(() => {}); }), [coords]);

  // Search: StromPulse communities + any place in the world
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const text = q.trim();
    if (text.length < 2) { setSaved([]); setPlaces([]); setSearching(false); return; }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const [s, p] = await Promise.all([searchSavedCommunities(text, coords), searchPlaces(text, coords, session.current)]);
      setSaved(s);
      setPlaces(p);
      setSearching(false);
    }, 350);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [q, coords]);

  const tierOk = (t: CommunityTier) => TIER_FILTERS.find((f) => f.id === tier)!.tiers.includes(t);

  const markJoined = (key: string, id: string, member_count: number) => {
    const patch = (list: Community[]) => list.map((x) => (x.key === key ? { ...x, id, member_count, is_member: true } : x));
    setNearby(patch); setSaved(patch);
  };

  const onJoin = async (comm: Community) => {
    setBusyKey(comm.key);
    try {
      const r = await joinCommunity(comm);
      markJoined(comm.key, r.id, r.member_count);
    } catch (e) {
      Alert.alert("Couldn't join", communityErrorMessage(e));
    } finally {
      setBusyKey(null);
    }
  };

  const pickHome = !!route.params?.pickHome;

  const chooseHome = (comm: Community) => {
    Keyboard.dismiss();
    Alert.alert("Set as my community?", `${comm.name} will be your community — where you live now. You'll join it and get its posts and alerts. You can change it any time.`, [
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

  const openPlace = async (p: PlaceSuggestion) => {
    setBusyKey(p.placeId);
    const comm = await resolvePlace(p.placeId, session.current);
    session.current = newSessionToken(); // a pick ends the billing session
    setBusyKey(null);
    if (!comm) {
      Alert.alert("Couldn't open", "We couldn't load that place. Check your connection and try again.");
      return;
    }
    // Already on StromPulse under the same key? Use that one.
    const existing = [...saved, ...nearby, ...mine].find((x) => x.key === comm.key && x.id);
    open(existing || comm);
  };

  // ---------- lists ----------
  const sections = useMemo(() => {
    if (q.trim().length >= 2) {
      const savedNames = new Set(saved.map((s) => s.name.toLowerCase()));
      const s = saved.filter((x) => tierOk(x.tier));
      const p = places.filter((x) => tierOk(x.tier) && !savedNames.has(x.title.toLowerCase()));
      return [
        ...(s.length ? [{ title: "On StromPulse", data: s.map((x) => ({ kind: "community", c: x }) as Row) }] : []),
        ...(p.length ? [{ title: "Places worldwide", data: p.map((x) => ({ kind: "place", p: x }) as Row) }] : []),
      ];
    }
    if (view === "mine") {
      // Each area I joined, with the streets & buildings I joined inside it listed underneath
      const tops = mine.filter((x) => tierOk(x.tier));
      const subs = mine.filter((x) => isSubTier(x.tier));
      const placed = new Set<string>();
      const rows: Row[] = [];
      tops.forEach((t) => {
        rows.push({ kind: "community", c: t });
        subs.filter((sc) => !placed.has(sc.key) && uplineOf(sc, mine)?.key === t.key).forEach((sc) => {
          placed.add(sc.key);
          rows.push({ kind: "community", c: sc, child: true });
        });
      });
      const out = rows.length ? [{ title: `Joined (${tops.length})`, data: rows }] : [];
      const orphans = tier === "all" ? subs.filter((sc) => !placed.has(sc.key)) : [];
      if (orphans.length) out.push({ title: "Streets & buildings you joined", data: orphans.map((x) => ({ kind: "community", c: x }) as Row) });
      return out;
    }
    const list = nearby.filter((x) => tierOk(x.tier));
    const order: CommunityTier[] = ["neighbourhood", "district", "city"];
    return order
      .map((t) => ({ title: TIER_LABEL[t], data: list.filter((x) => x.tier === t).map((x) => ({ kind: "community", c: x }) as Row) }))
      .filter((s) => s.data.length);
  }, [q, saved, places, nearby, mine, view, tier]);

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === "place") {
      const p = item.p;
      return (
        <TouchableOpacity onPress={() => openPlace(p)} activeOpacity={0.8}>
          <XStack alignItems="center" backgroundColor={c.cardBg} borderRadius={18} borderWidth={1} borderColor={c.divider} padding={12} marginBottom={8} gap={12}>
            <CommunityIcon tier={p.tier} size={40} />
            <YStack flex={1}>
              <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text} numberOfLines={1}>{p.title}</TText>
              <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} numberOfLines={1}>{p.subtitle || TIER_LABEL[p.tier]}</TText>
              <TText fontFamily="Chirp-Bold" fontSize={10} color={GREEN} marginTop={2}>{TIER_LABEL[p.tier].toUpperCase()} · NEW ON STROMPULSE</TText>
            </YStack>
            {busyKey === p.placeId ? <ActivityIndicator color={GREEN} /> : <Feather name="chevron-right" size={18} color={c.sub} />}
          </XStack>
        </TouchableOpacity>
      );
    }
    const m = item.c;
    return (
      <TouchableOpacity onPress={() => open(m)} activeOpacity={0.8} style={item.child ? { marginLeft: 26 } : undefined}>
        <XStack alignItems="center" backgroundColor={c.cardBg} borderRadius={18} borderWidth={1} borderColor={m.is_member ? GREEN : c.divider} padding={12} marginBottom={8} gap={12}>
          <CommunityIcon tier={m.tier} size={40} />
          <YStack flex={1}>
            <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text} numberOfLines={1}>{m.name}</TText>
            <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} numberOfLines={1}>
              {compactCount(m.member_count)} members{m.distance_km != null ? ` · ${distanceLabel(m.distance_km)}` : ""}{m.city && m.city !== m.name ? ` · ${m.city}` : m.country ? ` · ${m.country}` : ""}
            </TText>
          </YStack>
          {m.is_member ? (
            <XStack alignItems="center" gap={4} borderWidth={1} borderColor={GREEN} borderRadius={12} paddingHorizontal={10} paddingVertical={6}>
              <Feather name="check" size={12} color={GREEN} />
              <TText fontFamily="Chirp-Bold" fontSize={12} color={GREEN}>Joined</TText>
            </XStack>
          ) : (
            <TouchableOpacity onPress={() => onJoin(m)} disabled={busyKey === m.key}>
              <GXStack backgroundColor={GREEN} borderRadius={12} paddingHorizontal={16} paddingVertical={7} minWidth={64} justifyContent="center">
                {busyKey === m.key ? <ActivityIndicator size="small" color="#FFF" /> : <TText fontFamily="Chirp-Bold" fontSize={12} color="#FFF">Join</TText>}
              </GXStack>
            </TouchableOpacity>
          )}
        </XStack>
      </TouchableOpacity>
    );
  };

  const searchingNow = q.trim().length >= 2;

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10} gap={10}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 6 }}>
            <Feather name="chevron-left" size={24} color={c.text} />
          </TouchableOpacity>
          <XStack flex={1} alignItems="center" backgroundColor={c.cardBg} borderWidth={1.5} borderColor={GREEN} borderRadius={24} paddingHorizontal={14}>
            <Feather name="search" size={16} color={GREEN} />
            <TextInput
              value={q}
              onChangeText={setQ}
              autoFocus={route.params?.startOn !== "mine" && !pickHome}
              placeholder="City, LGA, district, estate or campus…"
              placeholderTextColor={c.sub}
              returnKeyType="search"
              style={{ flex: 1, paddingVertical: Platform.OS === "ios" ? 12 : 8, paddingHorizontal: 10, fontFamily: "Chirp-Medium", fontSize: 15, color: c.text }}
            />
            {!!q && <TouchableOpacity onPress={() => setQ("")}><Feather name="x-circle" size={16} color={c.sub} /></TouchableOpacity>}
          </XStack>
        </XStack>

        {pickHome && (
          <YStack marginHorizontal={16} marginBottom={10} backgroundColor={c.greenSoft} borderRadius={18} padding={12}>
            <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>Choose my community</TText>
            <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginTop={2}>Pick the estate, neighbourhood or area where you live now. Search above if you've moved.</TText>
          </YStack>
        )}

        {!searchingNow && (
          <XStack marginHorizontal={16} backgroundColor={c.cardBg} borderRadius={14} borderWidth={1} borderColor={c.divider} padding={3} marginBottom={8}>
            {(["nearby", "mine"] as const).map((v) => (
              <TouchableOpacity key={v} style={{ flex: 1 }} onPress={() => setView(v)}>
                <YStack paddingVertical={8} borderRadius={11} alignItems="center" backgroundColor={view === v ? GREEN : "transparent"}>{(view === v) && <GradientFill radius={11} />}
                  <TText fontFamily="Chirp-Bold" fontSize={13} color={view === v ? "#FFF" : c.sub}>{v === "nearby" ? "Near me" : "My communities"}</TText>
                </YStack>
              </TouchableOpacity>
            ))}
          </XStack>
        )}

        <YStack>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 6 }}>
            {TIER_FILTERS.map((f) => <Chip key={f.id} label={f.label} active={tier === f.id} onPress={() => setTier(f.id)} />)}
          </ScrollView>
        </YStack>

        {loading && !searchingNow ? (
          <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
        ) : (
          <SectionList
            sections={sections as any}
            keyExtractor={(r: Row) => (r.kind === "place" ? `p-${r.p.placeId}` : `c-${r.c.key}`)}
            renderItem={renderRow as any}
            renderSectionHeader={({ section }: any) => (
              <TText fontFamily="Chirp-Bold" fontSize={11} color={c.sub} letterSpacing={1.4} marginTop={12} marginBottom={8} marginLeft={4}>
                {String(section.title).toUpperCase()}
              </TText>
            )}
            stickySectionHeadersEnabled={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
            ListHeaderComponent={searchingNow && searching ? <ActivityIndicator color={GREEN} style={{ marginTop: 14 }} /> : null}
            ListEmptyComponent={
              searchingNow ? (
                searching ? null : <EmptyState icon="map" title="No matches" body="Try a city, LGA, district, estate or campus name — anywhere in the world. Streets and buildings are inside each area once you join it." />
              ) : view === "mine" ? (
                <EmptyState icon="users" title="You haven't joined any community" body="Join the communities where you live, work or study to see and share their posts." />
              ) : coords ? (
                <EmptyState icon="map-pin" title="Nothing found nearby" body="Search for your area above." />
              ) : (
                <EmptyState icon="map-pin" title="Location is off" body="Turn on location to see communities near you, or search above." />
              )
            }
          />
        )}
      </SafeAreaView>
    </YStack>
  );
};

export default CommunitySearchScreen;
