// src/screens/ReelProfileScreen.tsx — someone's Stromreels: the reels they posted and reposted.
// On my own profile also the reels I liked and saved (only I can see those).
// Params: { userId?: string | null, author?: string }  (sample reels have no account, only an author name)
import React, { useCallback, useEffect, useState } from "react";
import { View, FlatList, TouchableOpacity, Image, ActivityIndicator, RefreshControl, Dimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { Avatar } from "../components/community/ui";
import { compactCount } from "../utils/communities";
import { Reel, ReelListKind, ReelStats, loadReelList, loadReelStats, onReelChanged, reelErrorMessage } from "../utils/reels";
import { getMyUserId, messageUser } from "../utils/chat";
import AsyncStorage from "@react-native-async-storage/async-storage";

const INK = "#0B0F0D";
const MUTED = "#6B7570";
const LINE = "#EEF1F0";
const GAP = 2;
const TILE_W = (Dimensions.get("window").width - GAP * 2) / 3;

const TABS: { kind: ReelListKind; label: string; icon: any; mineOnly?: boolean; empty: string }[] = [
  { kind: "posted", label: "Posts", icon: "grid", empty: "No reels posted yet." },
  { kind: "reposted", label: "Reposts", icon: "repeat", empty: "No reposts yet." },
  { kind: "liked", label: "Liked", icon: "heart", mineOnly: true, empty: "Reels you like show here." },
  { kind: "saved", label: "Saved", icon: "bookmark", mineOnly: true, empty: "Reels you save show here." },
];

const ReelProfileScreen = ({ navigation, route }: any) => {
  useFreshFonts();
  const insets = useSafeAreaInsets();
  const userId: string | null = route.params?.userId || null;
  const author: string | undefined = route.params?.author;
  const [me, setMe] = useState<string | null>(null);
  const [myName, setMyName] = useState<string>("");
  const [kind, setKind] = useState<ReelListKind>("posted");
  const [lists, setLists] = useState<Partial<Record<ReelListKind, Reel[]>>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<ReelStats>({ posts: 0, likes: 0, reposts: 0 });

  const mine = !!userId && userId === me;
  const name = author || (mine ? myName : "") || lists.posted?.[0]?.author_name || "Stromer";
  const tabs = TABS.filter((t) => !t.mineOnly || mine);

  useEffect(() => {
    getMyUserId().then(setMe);
    AsyncStorage.getItem("global_name").then((n) => setMyName(n || ""));
  }, []);

  const load = useCallback(async (k: ReelListKind, quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const list = await loadReelList({ kind: k, userId, author: userId ? null : author, limit: 60 });
      setLists((p) => ({ ...p, [k]: list }));
    } catch (e) {
      setError(reelErrorMessage(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, author]);

  // Fresh every time the page shows (after posting, liking or saving elsewhere)
  useFocusEffect(useCallback(() => {
    load(kind, !!lists[kind]);
    loadReelStats(userId, userId ? null : author).then(setStats);
  }, [kind, userId, author]));

  useEffect(() => onReelChanged((id, patch) => setLists((p) => {
    const out: typeof p = {};
    (Object.keys(p) as ReelListKind[]).forEach((k) => {
      let l = p[k] || [];
      if (patch === null) l = l.filter((r) => r.id !== id);
      else {
        l = l.map((r) => (r.id === id ? { ...r, ...patch } : r));
        if (k === "saved" && patch.saved_by_me === false) l = l.filter((r) => r.id !== id);
        if (k === "liked" && patch.liked_by_me === false) l = l.filter((r) => r.id !== id);
      }
      out[k] = l;
    });
    return out;
  })), []);

  const list = lists[kind] || [];
  const tab = tabs.find((t) => t.kind === kind) || tabs[0];
  const open = (i: number) => navigation.navigate("ReelsScreen", {
    collection: { title: `${mine ? "My" : `${name.split(" ")[0]}'s`} ${tab.label.toLowerCase()}`, reels: list, index: i },
  });

  const header = (
    <YStack>
      <YStack alignItems="center" paddingTop={10} paddingHorizontal={20}>
        <Avatar name={name} userId={userId} size={92} />
        <TText fontFamily={F.b} fontSize={20} color={INK} marginTop={12}>{name}</TText>
        <TText fontFamily={F.m} fontSize={13.5} color={MUTED} marginTop={2}>@{name.replace(/\s+/g, "")}</TText>
        <XStack marginTop={16} gap={34}>
          {[["Posts", stats.posts], ["Likes", stats.likes], ["Reposts", stats.reposts]].map(([l, n]) => (
            <YStack key={l as string} alignItems="center">
              <TText fontFamily={F.b} fontSize={18} color={INK}>{compactCount(n as number)}</TText>
              <TText fontFamily={F.r} fontSize={12.5} color={MUTED}>{l as string}</TText>
            </YStack>
          ))}
        </XStack>
        <XStack marginTop={16} gap={10}>
          {mine ? (
            <TouchableOpacity onPress={() => navigation.navigate("CreateReelScreen")} activeOpacity={0.85}>
              <XStack height={40} paddingHorizontal={20} borderRadius={20} backgroundColor={GREEN} alignItems="center" gap={6}>
                <Feather name="plus" size={17} color="#FFF" />
                <TText fontFamily={F.b} fontSize={14} color="#FFF">Post a reel</TText>
              </XStack>
            </TouchableOpacity>
          ) : userId ? (
            <>
              <TouchableOpacity onPress={() => messageUser(navigation, userId, name)} activeOpacity={0.85}>
                <XStack height={40} paddingHorizontal={20} borderRadius={20} backgroundColor={GREEN} alignItems="center" gap={6}>
                  <Feather name="message-circle" size={16} color="#FFF" />
                  <TText fontFamily={F.b} fontSize={14} color="#FFF">Message</TText>
                </XStack>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigation.navigate("UserProfileScreen", { userId, name })} activeOpacity={0.85}>
                <XStack height={40} paddingHorizontal={18} borderRadius={20} borderWidth={1} borderColor="#DDE3E0" alignItems="center" gap={6}>
                  <Feather name="user" size={16} color={INK} />
                  <TText fontFamily={F.b} fontSize={14} color={INK}>Community profile</TText>
                </XStack>
              </TouchableOpacity>
            </>
          ) : null}
        </XStack>
        {mine && <TText fontFamily={F.r} fontSize={12} color={MUTED} marginTop={10}>Only you can see your Liked and Saved reels.</TText>}
      </YStack>
      <XStack marginTop={18} borderBottomWidth={1} borderColor={LINE}>
        {tabs.map((t) => {
          const on = t.kind === kind;
          return (
            <TouchableOpacity key={t.kind} onPress={() => setKind(t.kind)} style={{ flex: 1 }} activeOpacity={0.8}>
              <YStack alignItems="center" paddingVertical={11} borderBottomWidth={2.5} borderColor={on ? INK : "transparent"}>
                <XStack alignItems="center" gap={5}>
                  <Feather name={t.icon} size={15} color={on ? INK : MUTED} />
                  <TText fontFamily={F.b} fontSize={13} color={on ? INK : MUTED}>{t.label}</TText>
                </XStack>
              </YStack>
            </TouchableOpacity>
          );
        })}
      </XStack>
    </YStack>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#FFF" }}>
      <XStack alignItems="center" paddingHorizontal={12} paddingTop={insets.top + 6} paddingBottom={8}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Back">
          <Feather name="chevron-left" size={27} color={INK} />
        </TouchableOpacity>
        <TText fontFamily={F.b} fontSize={16.5} color={INK} flex={1} textAlign="center" marginRight={27}>{mine ? "My Stromreels" : "Stromreels"}</TText>
      </XStack>
      <FlatList
        data={list}
        key={kind}
        numColumns={3}
        keyExtractor={(r) => `${kind}-${r.id}`}
        ListHeaderComponent={header}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={GREEN} colors={[GREEN]} onRefresh={() => { setRefreshing(true); load(kind, true); loadReelStats(userId, userId ? null : author).then(setStats); }} />}
        ListEmptyComponent={
          loading ? <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} /> : (
            <YStack alignItems="center" paddingTop={40} paddingHorizontal={40}>
              <Ionicons name="film-outline" size={40} color="#C5CEC9" />
              <TText fontFamily={F.m} fontSize={14} color={MUTED} marginTop={8} textAlign="center">{error || tab.empty}</TText>
            </YStack>
          )
        }
        renderItem={({ item, index }) => (
          <TouchableOpacity onPress={() => open(index)} activeOpacity={0.85} style={{ marginBottom: GAP }}>
            <View style={{ width: TILE_W, height: TILE_W * 1.6, backgroundColor: "#1A1F1C" }}>
              {item.thumb_url ? (
                <Image source={{ uri: item.thumb_url }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
              ) : (
                <YStack flex={1} justifyContent="center" alignItems="center" padding={8}>
                  <Ionicons name="play-circle" size={30} color="rgba(255,255,255,0.8)" />
                  <TText fontFamily={F.m} fontSize={11} color="rgba(255,255,255,0.8)" marginTop={6} numberOfLines={3} textAlign="center">{item.caption}</TText>
                </YStack>
              )}
              {kind !== "posted" && (
                <YStack position="absolute" top={6} left={6} backgroundColor="rgba(0,0,0,0.5)" borderRadius={10} paddingHorizontal={6} paddingVertical={2}>
                  <TText fontFamily={F.b} fontSize={10.5} color="#FFF" numberOfLines={1} maxWidth={TILE_W - 24}>{item.author_name.split(" ")[0]}</TText>
                </YStack>
              )}
              <XStack position="absolute" left={6} bottom={6} alignItems="center" gap={3}>
                <Ionicons name="heart" size={13} color="#FFF" />
                <TText fontFamily={F.b} fontSize={12} color="#FFF" style={{ textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 3 }}>{compactCount(item.like_count)}</TText>
              </XStack>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
};

export default ReelProfileScreen;
