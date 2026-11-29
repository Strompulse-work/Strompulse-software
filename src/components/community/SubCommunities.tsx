// src/components/community/SubCommunities.tsx — streets, landmarks, buildings and businesses
// listed inside their upline (a city, district or estate) once you've joined it.
import React, { useEffect, useRef, useState } from "react";
import { TouchableOpacity, TextInput, ActivityIndicator, Alert, Keyboard } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../GreenGradient";
import { MagnifyingGlass, X, Check, Plus, CaretDown, CaretUp } from "phosphor-react-native";
import {
  Community, Coords, PlaceSuggestion, getSubCommunities, searchPlaces, resolvePlace, joinCommunity, newSessionToken,
  communityErrorMessage, compactCount, onCommunitiesChanged, isSubTier, TIER_LABEL,
} from "../../utils/communities";
import { useCColors, GREEN, CommunityIcon } from "./ui";
import { F } from "../../theme/fresh";

const SHOW = 4;

const SubCommunities = ({ parent, me, navigation }: { parent: Community; me: Coords | null; navigation: any }) => {
  const c = useCColors();
  const [list, setList] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const session = useRef(newSessionToken());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = () => getSubCommunities(parent, me).then(setList).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => { refresh(); }, [parent.key]);
  useEffect(() => onCommunitiesChanged(refresh), [parent.key]);

  // Search streets & buildings around this area only
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const text = q.trim();
    if (text.length < 2) { setPlaces([]); setSearching(false); return; }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const found = await searchPlaces(`${text} ${parent.name}`, { lat: parent.lat, lng: parent.lng }, session.current);
      setPlaces(found.filter((p) => isSubTier(p.tier)));
      setSearching(false);
    }, 350);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [q]);

  const open = (comm: Community) => navigation.push("CommunityDetailScreen", { communityId: comm.id, community: comm, name: comm.name });

  const join = async (comm: Community) => {
    setBusy(comm.key);
    try {
      const r = await joinCommunity(comm);
      setList((prev) => prev.map((x) => (x.key === comm.key ? { ...x, id: r.id, member_count: r.member_count, is_member: true } : x)));
    } catch (e) {
      Alert.alert("Couldn't join", communityErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const openPlace = async (p: PlaceSuggestion) => {
    setBusy(p.placeId);
    const comm = await resolvePlace(p.placeId, session.current);
    session.current = newSessionToken();
    setBusy(null);
    if (!comm) { Alert.alert("Couldn't open", "We couldn't load that place. Check your connection and try again."); return; }
    Keyboard.dismiss();
    open(list.find((x) => x.key === comm.key && x.id) || comm);
  };

  const Row = ({ item }: { item: Community }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={() => open(item)}>
      <XStack alignItems="center" gap={10} paddingVertical={9}>
        <CommunityIcon tier={item.tier} size={36} />
        <YStack flex={1}>
          <TText fontFamily={F.b} fontSize={13.5} color={c.text} numberOfLines={1}>{item.name}</TText>
          <TText fontFamily={F.r} fontSize={11.5} color={c.sub} numberOfLines={1}>{compactCount(item.member_count)} member{item.member_count === 1 ? "" : "s"}</TText>
        </YStack>
        {item.is_member ? (
          <YStack width={30} height={30} borderRadius={15} backgroundColor={GREEN} justifyContent="center" alignItems="center"><Check size={14} color="#FFF" weight="bold" /></YStack>
        ) : (
          <TouchableOpacity onPress={() => join(item)} disabled={busy === item.key} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <GXStack height={30} paddingHorizontal={12} borderRadius={15} backgroundColor={GREEN} alignItems="center" gap={4}>
              {busy === item.key ? <ActivityIndicator size="small" color="#FFF" /> : <><Plus size={12} color="#FFF" weight="bold" /><TText fontFamily={F.b} fontSize={12} color="#FFF">Join</TText></>}
            </GXStack>
          </TouchableOpacity>
        )}
      </XStack>
    </TouchableOpacity>
  );

  const groups: { tier: "street" | "place"; label: string }[] = [
    { tier: "street", label: "Streets, roads & landmarks" },
    { tier: "place", label: "Buildings & businesses" },
  ];

  return (
    <YStack marginHorizontal={16} marginBottom={14} backgroundColor={c.cardBg} borderRadius={24} padding={14} {...c.shadow}>
      <TText fontFamily={F.b} fontSize={16} color={c.text}>Inside {parent.name}</TText>
      <TText fontFamily={F.r} fontSize={12} color={c.sub} marginTop={2}>Streets, landmarks, buildings and businesses in this {TIER_LABEL[parent.tier].split(" · ")[0].toLowerCase()}.</TText>

      <XStack marginTop={12} backgroundColor={c.soft} borderRadius={20} height={42} paddingHorizontal={12} alignItems="center" gap={8}>
        <MagnifyingGlass size={15} color={c.sub} weight="bold" />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={`Find a street or building in ${parent.name}`}
          placeholderTextColor={c.sub}
          style={{ flex: 1, fontFamily: F.r, fontSize: 13.5, color: c.text, paddingVertical: 0 }}
        />
        {searching ? <ActivityIndicator size="small" color={GREEN} /> : !!q && (
          <TouchableOpacity onPress={() => setQ("")}><X size={14} color={c.sub} weight="bold" /></TouchableOpacity>
        )}
      </XStack>

      {q.trim().length >= 2 ? (
        <YStack marginTop={6}>
          {!searching && places.length === 0 && <TText fontFamily={F.r} fontSize={12.5} color={c.sub} paddingVertical={10}>No streets or buildings match.</TText>}
          {places.map((p) => (
            <TouchableOpacity key={p.placeId} onPress={() => openPlace(p)} activeOpacity={0.85}>
              <XStack alignItems="center" gap={10} paddingVertical={9}>
                <CommunityIcon tier={p.tier} size={36} />
                <YStack flex={1}>
                  <TText fontFamily={F.b} fontSize={13.5} color={c.text} numberOfLines={1}>{p.title}</TText>
                  <TText fontFamily={F.r} fontSize={11.5} color={c.sub} numberOfLines={1}>{p.subtitle || TIER_LABEL[p.tier]}</TText>
                </YStack>
                {busy === p.placeId && <ActivityIndicator size="small" color={GREEN} />}
              </XStack>
            </TouchableOpacity>
          ))}
        </YStack>
      ) : loading ? (
        <ActivityIndicator color={GREEN} style={{ marginTop: 14 }} />
      ) : (
        groups.map((g) => {
          const items = list.filter((x) => x.tier === g.tier);
          const open_ = !!expanded[g.tier];
          return (
            <YStack key={g.tier} marginTop={12}>
              <TText fontFamily={F.m} fontSize={12} color={c.sub} marginBottom={2}>{g.label}</TText>
              {items.length === 0 ? (
                <TText fontFamily={F.r} fontSize={12.5} color={c.sub} paddingVertical={6}>None yet — search above to start one.</TText>
              ) : (
                <>
                  {(open_ ? items : items.slice(0, SHOW)).map((x) => <Row key={x.key} item={x} />)}
                  {items.length > SHOW && (
                    <TouchableOpacity onPress={() => setExpanded((e) => ({ ...e, [g.tier]: !open_ }))}>
                      <XStack alignItems="center" gap={4} paddingVertical={6}>
                        <TText fontFamily={F.m} fontSize={12.5} color={c.accentText}>{open_ ? "Show less" : `Show all ${items.length}`}</TText>
                        {open_ ? <CaretUp size={12} color={c.accentText} weight="bold" /> : <CaretDown size={12} color={c.accentText} weight="bold" />}
                      </XStack>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </YStack>
          );
        })
      )}
    </YStack>
  );
};

export default SubCommunities;
