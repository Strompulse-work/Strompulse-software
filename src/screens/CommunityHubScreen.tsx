// src/screens/CommunityHubScreen.tsx — the "Communities" tab (replaces the old Stromer tab)
// Discuss, ask, share and connect about Electricity, Security and Safety.
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, Image, Alert, ScrollView,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useChatUnreadTotal } from "../utils/chat";
import {
  Community, Coords, Post, PostCategory, CATEGORIES, getMyCoords, getNearbyCommunities, myCommunities, joinCommunity,
  loadFeed, onCommunitiesChanged, communityErrorMessage, distanceLabel, compactCount, TIER_LABEL,
} from "../utils/communities";
import { useCColors, GREEN, IconButton, Skyline, CommunityIcon, Chip, ComposeFab, EmptyState } from "../components/community/ui";
import PostCard, { usePostActions, usePostSync } from "../components/community/PostCard";

const PAGE = 15;
type Tab = "joined" | "other";

const CommunityHubScreen = ({ navigation }: any) => {
  const c = useCColors();
  const unread = useChatUnreadTotal();
  const actions = usePostActions(navigation);

  const [coords, setCoords] = useState<Coords | null>(null);
  const [locationOff, setLocationOff] = useState(false);
  const [nearby, setNearby] = useState<Community[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [mine, setMine] = useState<Community[]>([]);
  const [joining, setJoining] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("joined");
  const [category, setCategory] = useState<PostCategory | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const reqId = useRef(0);

  usePostSync(setPosts);

  // ---------- communities ----------
  const loadMine = useCallback(async (near?: Coords | null) => {
    try { setMine(await myCommunities(near)); } catch {}
  }, []);

  const loadNearby = useCallback(async (force = false) => {
    setNearbyLoading(true);
    const here = await getMyCoords(true);
    setCoords(here);
    setLocationOff(!here);
    if (here) {
      try { setNearby(await getNearbyCommunities(here, force)); } catch {}
    }
    setNearbyLoading(false);
    loadMine(here);
    return here;
  }, []);

  // ---------- feed ----------
  const loadPosts = useCallback(async (reset: boolean, opts?: { tab?: Tab; category?: PostCategory | null; near?: Coords | null }) => {
    const t = opts?.tab ?? tab;
    const cat = opts && "category" in opts ? opts.category : category;
    const id = ++reqId.current;
    if (reset) { setFeedLoading(true); setFeedError(null); } else setLoadingMore(true);
    try {
      const rows = await loadFeed({
        mode: t, category: cat, sort: t === "other" ? "hot" : "new",
        offset: reset ? 0 : posts.length, limit: PAGE, near: opts?.near ?? coords,
      });
      if (id !== reqId.current) return;
      setPosts((prev) => (reset ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))]));
      setHasMore(rows.length === PAGE);
    } catch (e) {
      if (id === reqId.current) setFeedError(communityErrorMessage(e));
    } finally {
      if (id === reqId.current) { setFeedLoading(false); setLoadingMore(false); }
    }
  }, [tab, category, posts.length, coords]);

  useEffect(() => {
    (async () => {
      const here = await loadNearby();
      loadPosts(true, { near: here });
    })();
  }, []);

  // Refresh when something changes elsewhere (joined/left a community, new post, blocked someone)
  useEffect(() => onCommunitiesChanged(() => { loadMine(coords); loadPosts(true); }), [coords, tab, category]);

  // Coming back to the tab: refresh the feed quietly
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    loadMine(coords);
  }, [coords]));

  const onRefresh = async () => {
    setRefreshing(true);
    const here = await loadNearby(true);
    await loadPosts(true, { near: here });
    setRefreshing(false);
  };

  const switchTab = (t: Tab) => {
    if (t === tab) return;
    setTab(t);
    setPosts([]);
    loadPosts(true, { tab: t });
  };
  const switchCategory = (cat: PostCategory | null) => {
    setCategory(cat);
    setPosts([]);
    loadPosts(true, { category: cat });
  };

  // ---------- actions ----------
  const onJoin = async (comm: Community) => {
    setJoining(comm.key);
    try {
      const { id, member_count } = await joinCommunity(comm);
      setNearby((prev) => prev.map((x) => (x.key === comm.key ? { ...x, id, member_count, is_member: true } : x)));
      loadMine(coords);
    } catch (e) {
      Alert.alert("Couldn't join", communityErrorMessage(e));
    } finally {
      setJoining(null);
    }
  };

  const openCommunity = (comm: Community) => navigation.navigate("CommunityDetailScreen", { communityId: comm.id, community: comm, name: comm.name });

  const onCompose = () => {
    if (!mine.length) {
      Alert.alert("Join a community first", "Join the community where you live or work, then you can post there.", [
        { text: "Not now", style: "cancel" },
        { text: "Find my community", onPress: () => navigation.navigate("CommunitySearchScreen") },
      ]);
      return;
    }
    navigation.navigate("CreatePostScreen");
  };

  // ---------- header ----------
  // One compact row: communities I joined first, then the ones near me (join with the small +)
  const rowCommunities = [
    ...mine,
    ...nearby.filter((n) => !mine.some((m) => m.key === n.key || (n.id && m.id === n.id))),
  ];

  const CommunityChip = ({ item }: { item: Community }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={() => openCommunity(item)}>
      <XStack
        height={42} alignItems="center" gap={7} backgroundColor={c.cardBg} borderRadius={21} borderWidth={1}
        borderColor={item.is_member ? GREEN : c.divider} paddingLeft={5} paddingRight={5} marginRight={8}
      >
        <CommunityIcon tier={item.tier} size={30} />
        <YStack maxWidth={112}>
          <TText fontFamily="Chirp-Heavy" fontSize={12} color={c.text} numberOfLines={1}>{item.name}</TText>
          <TText fontFamily="Chirp-Medium" fontSize={9.5} color={c.sub} numberOfLines={1}>
            {compactCount(item.member_count)} member{item.member_count === 1 ? "" : "s"}{!item.is_member && item.distance_km != null ? ` · ${distanceLabel(item.distance_km)}` : ""}
          </TText>
        </YStack>
        {item.is_member ? (
          <YStack width={28} height={28} borderRadius={14} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
            <Feather name="check" size={14} color={GREEN} />
          </YStack>
        ) : (
          <TouchableOpacity disabled={joining === item.key} onPress={() => onJoin(item)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <YStack width={28} height={28} borderRadius={14} backgroundColor={GREEN} justifyContent="center" alignItems="center">
              {joining === item.key ? <ActivityIndicator size="small" color="#FFF" /> : <Feather name="plus" size={15} color="#FFF" />}
            </YStack>
          </TouchableOpacity>
        )}
      </XStack>
    </TouchableOpacity>
  );

  const header = (
    <YStack>
      {/* Brand + saved + chats */}
      <YStack>
        <YStack position="absolute" left={0} right={0} bottom={0}><Skyline height={56} /></YStack>
        <XStack alignItems="center" paddingHorizontal={20} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={16}>
          <Image source={require("../../assets/images/strompulselogo.png")} style={{ width: 34, height: 34 }} resizeMode="contain" />
          <YStack flex={1} alignItems="center" paddingHorizontal={6}>
            <TText fontFamily="SoraTitle-Bold" fontSize={20} color={c.text} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Stromer Communities</TText>
            <TText fontFamily="Chirp-Bold" fontSize={9} color={c.sub} letterSpacing={1.6} marginTop={2} numberOfLines={1}>DISCUSS • ASK • SHARE • CONNECT</TText>
          </YStack>
          <XStack gap={8}>
            <IconButton icon="bookmark" size={46} onPress={() => navigation.navigate("SavedPostsScreen")} />
            <IconButton icon="message-circle" size={46} badge={unread} onPress={() => navigation.navigate("ChatListScreen")} />
          </XStack>
        </XStack>
      </YStack>

      {/* Find (slim) */}
      <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("CommunitySearchScreen")} style={{ marginHorizontal: 20, marginBottom: 10 }}>
        <XStack backgroundColor={c.greenSoft} borderWidth={1.5} borderColor={GREEN} borderRadius={24} height={44} paddingHorizontal={16} alignItems="center" gap={10}>
          <Feather name="search" size={17} color={GREEN} />
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={14} color={c.text}>Find My Stromer Community</TText>
          <Feather name="globe" size={15} color={GREEN} />
        </XStack>
      </TouchableOpacity>

      {/* My + nearby communities: one compact row */}
      <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={22} marginBottom={6}>
        <TText fontFamily="Chirp-Bold" fontSize={10.5} color={c.sub} letterSpacing={1.3}>{mine.length ? "YOUR COMMUNITIES & NEARBY" : "COMMUNITIES NEAR YOU"}</TText>
        <TouchableOpacity onPress={() => navigation.navigate("CommunitySearchScreen", { startOn: mine.length ? "mine" : "nearby" })}>
          <XStack alignItems="center" gap={3}><TText fontFamily="Chirp-Bold" fontSize={12} color={GREEN}>See all</TText><Feather name="arrow-right" size={12} color={GREEN} /></XStack>
        </TouchableOpacity>
      </XStack>
      {nearbyLoading && !rowCommunities.length ? (
        <XStack paddingHorizontal={20} marginBottom={12} height={42} alignItems="center"><ActivityIndicator color={GREEN} /></XStack>
      ) : locationOff && !rowCommunities.length ? (
        <XStack marginHorizontal={20} marginBottom={12} backgroundColor={c.cardBg} borderRadius={14} borderWidth={1} borderColor={c.divider} paddingHorizontal={12} paddingVertical={9} alignItems="center" gap={10}>
          <Feather name="map-pin" size={15} color={GREEN} />
          <TText flex={1} fontFamily="Chirp-Medium" fontSize={11.5} color={c.sub}>Turn on location to see communities around you.</TText>
          <TouchableOpacity onPress={() => loadNearby(true)}><TText fontFamily="Chirp-Bold" fontSize={12} color={GREEN}>Retry</TText></TouchableOpacity>
        </XStack>
      ) : (
        <FlatList
          horizontal
          data={rowCommunities}
          keyExtractor={(x) => x.id || x.key}
          renderItem={({ item }) => <CommunityChip item={item} />}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}
          ListEmptyComponent={<TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub}>No communities found around you yet — search for yours.</TText>}
        />
      )}

      {/* Feed tabs (like Following / For you on X) */}
      <XStack marginHorizontal={20} backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider} padding={4} marginBottom={10}>
        {(["joined", "other"] as Tab[]).map((t) => (
          <TouchableOpacity key={t} style={{ flex: 1 }} onPress={() => switchTab(t)}>
            <YStack paddingVertical={9} borderRadius={12} alignItems="center" backgroundColor={tab === t ? GREEN : "transparent"}>
              <TText fontFamily="Chirp-Heavy" fontSize={13} color={tab === t ? "#FFF" : c.sub}>{t === "joined" ? "Joined" : "Other communities"}</TText>
            </YStack>
          </TouchableOpacity>
        ))}
      </XStack>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, paddingBottom: 12 }}>
        <Chip label="All posts" active={category === null} onPress={() => switchCategory(null)} icon="layers" />
        {CATEGORIES.map((cat) => (
          <Chip key={cat.id} label={cat.label} icon={cat.icon} color={cat.color} active={category === cat.id} onPress={() => switchCategory(cat.id)} />
        ))}
      </ScrollView>
    </YStack>
  );

  const empty = feedLoading ? (
    <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />
  ) : feedError ? (
    <EmptyState icon="wifi-off" title="Couldn't load posts" body={feedError} action="Try again" onAction={() => loadPosts(true)} />
  ) : tab === "joined" ? (
    mine.length ? (
      <EmptyState icon="edit-3" title="No posts yet" body="Be the first to share an update, ask a question or post a safety tip in your communities." action="Create a post" onAction={onCompose} />
    ) : (
      <EmptyState icon="users" title="Join your first community" body="Posts from the communities you join appear here. Join the area where you live, work or study." action="Find my community" onAction={() => navigation.navigate("CommunitySearchScreen")} />
    )
  ) : (
    <EmptyState icon="globe" title="Nothing here yet" body="Posts from communities you haven't joined will show here." />
  );

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <YStack paddingHorizontal={16}>
              <PostCard post={item} actions={actions} navigation={navigation} horizontalPadding={16} />
            </YStack>
          )}
          ListEmptyComponent={empty}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={GREEN} style={{ marginVertical: 16 }} /> : null}
          onEndReached={() => { if (hasMore && !loadingMore && !feedLoading && posts.length) loadPosts(false); }}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
          contentContainerStyle={{ paddingBottom: 170 }}
          showsVerticalScrollIndicator={false}
        />
      </SafeAreaView>
      <ComposeFab onPress={onCompose} />
      {actions.sheets}
    </YStack>
  );
};

export default CommunityHubScreen;