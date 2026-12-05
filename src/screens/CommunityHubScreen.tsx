// src/screens/CommunityHubScreen.tsx — the "Information" tab (formerly Stromers)
// Discuss, ask, share and connect about Electricity, Security and Safety.
// Posts: For you (every post + STROMPULSE NEWS automated updates) · Following (communities I joined) ·
// My community (where I live now — also where you find and join communities).
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, Alert,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../components/GreenGradient";
import { useFocusEffect } from "@react-navigation/native";
import {
  Community, Coords, Post, PostCategory, getMyCoords, getNearbyCommunities, myCommunities, joinCommunity,
  loadFeed, onCommunitiesChanged, communityErrorMessage, distanceLabel, compactCount, TIER_LABEL,
  getHomeCommunity, setHomeCommunity, suggestHomeCommunity, isTopTier,
} from "../utils/communities";
import { useCColors, CommunityIcon, ComposeFab, EmptyState } from "../components/community/ui";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { FreshHeader, Title, SeeAll, Segmented, useFreshMenu } from "../components/fresh";
import { MagnifyingGlass, Globe, Check, Plus, MapPin, House, BookmarkSimple, PencilSimple } from "phosphor-react-native";
import PostCard, { usePostActions, usePostSync, NewsCard } from "../components/community/PostCard";
import { loadNews, NewsItem, onNewsChanged, patchNewsList } from "../utils/news";

const PAGE = 15;
type Tab = "foryou" | "following" | "mine";

const byNewest = (a: Post, b: Post) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

const CommunityHubScreen = ({ navigation }: any) => {
  const c = useCColors();
  const fontsReady = useFreshFonts();
  const menu = useFreshMenu(navigation);
  const actions = usePostActions(navigation);

  const [coords, setCoords] = useState<Coords | null>(null);
  const [locationOff, setLocationOff] = useState(false);
  const [nearby, setNearby] = useState<Community[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [mine, setMine] = useState<Community[]>([]);
  const [home, setHome] = useState<Community | null>(null);
  const [homeLoaded, setHomeLoaded] = useState(false);
  const [settingHome, setSettingHome] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("foryou");
  // No topic filter on this tab — each post card already shows Electricity / Security / Safety
  const category: PostCategory | null = null;
  const [posts, setPosts] = useState<Post[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const reqId = useRef(0);
  // "For you" mixes two server feeds, so it keeps a page offset for each
  const forYouOffsets = useRef({ joined: 0, other: 0 });

  usePostSync(setPosts);
  // likes / saves on news made anywhere (e.g. the story page) show here too
  useEffect(() => onNewsChanged((id, patch) => setNews((prev) => patchNewsList(prev, id, patch))), []);

  // ---------- communities ----------
  const loadMine = useCallback(async (near?: Coords | null) => {
    try { setMine(await myCommunities(near)); } catch {}
  }, []);

  const loadHome = useCallback(async () => {
    const h = await getHomeCommunity();
    setHome(h);
    setHomeLoaded(true);
    return h;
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
  const loadPosts = useCallback(async (reset: boolean, opts?: { tab?: Tab; category?: PostCategory | null; near?: Coords | null; home?: Community | null }) => {
    const t = opts?.tab ?? tab;
    const cat = opts && "category" in opts ? opts.category : category;
    const near = opts?.near ?? coords;
    const h = opts && "home" in opts ? opts.home : home;
    const id = ++reqId.current;
    if (reset) { setFeedLoading(true); setFeedError(null); } else setLoadingMore(true);
    try {
      let rows: Post[] = [];
      let more = false;
      if (t === "foryou") {
        if (reset) {
          forYouOffsets.current = { joined: 0, other: 0 };
          loadNews({ limit: 30 }).then((n) => { if (id === reqId.current) setNews(n); });
        }
        const off = forYouOffsets.current;
        const [a, b] = await Promise.all([
          loadFeed({ mode: "joined", category: cat, sort: "new", offset: off.joined, limit: PAGE, near }).catch(() => [] as Post[]),
          loadFeed({ mode: "other", category: cat, sort: "new", offset: off.other, limit: PAGE, near }),
        ]);
        forYouOffsets.current = { joined: off.joined + a.length, other: off.other + b.length };
        rows = [...a, ...b].sort(byNewest);
        more = a.length === PAGE || b.length === PAGE;
      } else if (t === "following") {
        rows = await loadFeed({ mode: "joined", category: cat, sort: "new", offset: reset ? 0 : posts.length, limit: PAGE, near });
        more = rows.length === PAGE;
      } else {
        if (!h?.id) { rows = []; more = false; }
        else {
          rows = await loadFeed({ mode: "community", communityId: h.id, category: cat, sort: "new", offset: reset ? 0 : posts.length, limit: PAGE, near });
          more = rows.length === PAGE;
        }
      }
      if (id !== reqId.current) return;
      setPosts((prev) => {
        const merged = reset ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))];
        // dedupe (a post can come back from both "For you" sources)
        const seen = new Set<string>();
        return merged.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
      });
      setHasMore(more);
    } catch (e) {
      if (id === reqId.current) setFeedError(communityErrorMessage(e));
    } finally {
      if (id === reqId.current) { setFeedLoading(false); setLoadingMore(false); }
    }
  }, [tab, category, posts.length, coords, home]);

  useEffect(() => {
    (async () => {
      const [here, h] = await Promise.all([loadNearby(), loadHome()]);
      loadPosts(true, { near: here, home: h });
    })();
  }, []);

  // Refresh when something changes elsewhere (joined/left a community, new post, blocked someone, moved home)
  useEffect(() => onCommunitiesChanged(async () => {
    loadMine(coords);
    const h = await loadHome();
    loadPosts(true, { home: h });
  }), [coords, tab, category]);

  // Coming back to the tab: refresh quietly
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    loadMine(coords);
    loadHome();
  }, [coords]));

  const onRefresh = async () => {
    setRefreshing(true);
    const [here, h] = await Promise.all([loadNearby(true), loadHome()]);
    await loadPosts(true, { near: here, home: h });
    setRefreshing(false);
  };

  const switchTab = (t: Tab) => {
    if (t === tab) return;
    setTab(t);
    setPosts([]);
    loadPosts(true, { tab: t });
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
  const changeHome = () => navigation.navigate("CommunitySearchScreen", { pickHome: true });

  const suggestion = suggestHomeCommunity(nearby);
  const applySuggestion = async () => {
    if (!suggestion) { changeHome(); return; }
    setSettingHome(true);
    try {
      const saved = await setHomeCommunity(suggestion);
      setHome(saved);
    } catch (e) {
      Alert.alert("Couldn't set your community", communityErrorMessage(e));
    } finally {
      setSettingHome(false);
    }
  };

  const onCompose = () => {
    if (tab === "mine" && home?.id) {
      navigation.navigate("CreatePostScreen", { communityId: home.id });
      return;
    }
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
  // One compact row: areas I joined first, then the ones near me (join with the small +).
  // Only Cities & LGAs, Districts and Neighbourhoods / Estates / Campuses show here — streets and
  // buildings are listed inside their area once you've joined it.
  const topMine = mine.filter((m) => isTopTier(m.tier));
  const rowCommunities = [
    ...topMine,
    ...nearby.filter((n) => isTopTier(n.tier) && !mine.some((m) => m.key === n.key || (n.id && m.id === n.id))),
  ];

  const CommunityChip = ({ item }: { item: Community }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={() => openCommunity(item)}>
      <XStack
        height={58} alignItems="center" gap={10} backgroundColor={c.cardBg} borderRadius={29}
        paddingLeft={7} paddingRight={8} marginRight={10} {...c.shadow}
      >
        <CommunityIcon tier={item.tier} size={44} />
        <YStack maxWidth={120}>
          <TText fontFamily={F.b} fontSize={14} color={c.text} numberOfLines={1}>{item.name}</TText>
          <TText fontFamily={F.r} fontSize={11.5} color={c.sub} numberOfLines={1}>
            {compactCount(item.member_count)} member{item.member_count === 1 ? "" : "s"}{!item.is_member && item.distance_km != null ? ` · ${distanceLabel(item.distance_km)}` : ""}
          </TText>
        </YStack>
        {item.is_member ? (
          <YStack width={32} height={32} borderRadius={16} backgroundColor={GREEN} justifyContent="center" alignItems="center">
            <Check size={16} color="#FFF" weight="bold" />
          </YStack>
        ) : (
          <TouchableOpacity disabled={joining === item.key} onPress={() => onJoin(item)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <GYStack width={32} height={32} borderRadius={16} backgroundColor={c.primary} justifyContent="center" alignItems="center">
              {joining === item.key ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Plus size={16} color={c.onPrimary} weight="bold" />}
            </GYStack>
          </TouchableOpacity>
        )}
      </XStack>
    </TouchableOpacity>
  );

  // "My community" card — where I live, with Change
  const HomeCard = () => {
    if (!homeLoaded) return null;
    if (home) {
      return (
        <TouchableOpacity activeOpacity={0.9} onPress={() => openCommunity(home)} style={{ marginTop: 14 }}>
          <XStack backgroundColor={c.cardBg} borderRadius={26} padding={12} alignItems="center" gap={12} borderWidth={1.5} borderColor={GREEN} {...c.shadow}>
            <YStack>
              <CommunityIcon tier={home.tier} size={48} />
              <YStack position="absolute" bottom={-2} right={-2} width={20} height={20} borderRadius={10} backgroundColor={GREEN} borderWidth={2} borderColor={c.cardBg} justifyContent="center" alignItems="center">
                <House size={10} color="#FFF" weight="fill" />
              </YStack>
            </YStack>
            <YStack flex={1}>
              <TText fontFamily={F.r} fontSize={11.5} color={c.sub}>My community · where I live</TText>
              <TText fontFamily={F.b} fontSize={16} color={c.text} numberOfLines={1}>{home.name}</TText>
              <TText fontFamily={F.r} fontSize={11.5} color={c.sub} numberOfLines={1}>{TIER_LABEL[home.tier]}{home.city && home.city !== home.name ? ` · ${home.city}` : ""}</TText>
            </YStack>
            <TouchableOpacity onPress={changeHome} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <XStack height={34} paddingHorizontal={12} borderRadius={17} backgroundColor={c.soft} alignItems="center" gap={5}>
                <PencilSimple size={13} color={c.text} weight="bold" />
                <TText fontFamily={F.b} fontSize={12} color={c.text}>Change</TText>
              </XStack>
            </TouchableOpacity>
          </XStack>
        </TouchableOpacity>
      );
    }
    return (
      <YStack marginTop={14} backgroundColor={c.cardBg} borderRadius={26} padding={16} gap={10} {...c.shadow}>
        <XStack alignItems="center" gap={10}>
          <YStack width={42} height={42} borderRadius={21} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
            <House size={20} color={c.accentText} weight="duotone" />
          </YStack>
          <YStack flex={1}>
            <TText fontFamily={F.b} fontSize={15.5} color={c.text}>Set your community</TText>
            <TText fontFamily={F.r} fontSize={12.5} color={c.sub}>Choose where you live now. You can change it whenever you relocate.</TText>
          </YStack>
        </XStack>
        <XStack gap={8}>
          {suggestion && (
            <TouchableOpacity style={{ flex: 1 }} onPress={applySuggestion} disabled={settingHome} activeOpacity={0.85}>
              <GXStack height={44} borderRadius={22} backgroundColor={c.primary} alignItems="center" justifyContent="center" gap={6} paddingHorizontal={10}>
                {settingHome ? <ActivityIndicator size="small" color={c.onPrimary} /> : (
                  <>
                    <MapPin size={14} color={c.onPrimary} weight="fill" />
                    <TText fontFamily={F.b} fontSize={13} color={c.onPrimary} numberOfLines={1}>Use {suggestion.name}</TText>
                  </>
                )}
              </GXStack>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={{ flex: suggestion ? 0 : 1 }} onPress={changeHome} activeOpacity={0.85}>
            <XStack height={44} borderRadius={22} backgroundColor={c.soft} alignItems="center" justifyContent="center" gap={6} paddingHorizontal={16}>
              <MagnifyingGlass size={14} color={c.text} weight="bold" />
              <TText fontFamily={F.b} fontSize={13} color={c.text}>{suggestion ? "Other" : "Choose my community"}</TText>
            </XStack>
          </TouchableOpacity>
        </XStack>
      </YStack>
    );
  };

  // "My community" tab: where I live, then finding and joining communities
  const communitiesBlock = (
    <YStack>
      <HomeCard />
      {/* Find */}
      <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("CommunitySearchScreen")} style={{ marginTop: 14 }}>
        <XStack backgroundColor={c.cardBg} borderWidth={1.5} borderColor={GREEN} borderRadius={26} height={52} paddingHorizontal={16} alignItems="center" gap={10} {...c.shadow}>
          <MagnifyingGlass size={19} color={c.accentText} weight="bold" />
          <TText flex={1} fontFamily={F.r} fontSize={14.5} color={c.sub}>Find a community</TText>
          <Globe size={18} color={c.sub} weight="duotone" />
        </XStack>
      </TouchableOpacity>

      {/* My + nearby communities */}
      <Title top={18} size={18} right={<SeeAll onPress={() => navigation.navigate("CommunitySearchScreen", { startOn: mine.length ? "mine" : "nearby" })} />}>
        {mine.length ? "Your communities" : "Near you"}
      </Title>
      {nearbyLoading && !rowCommunities.length ? (
        <XStack height={58} alignItems="center"><ActivityIndicator color={GREEN} /></XStack>
      ) : locationOff && !rowCommunities.length ? (
        <XStack backgroundColor={c.cardBg} borderRadius={24} paddingHorizontal={14} paddingVertical={12} alignItems="center" gap={10} {...c.shadow}>
          <MapPin size={18} color={c.accentText} weight="fill" />
          <TText flex={1} fontFamily={F.r} fontSize={13} color={c.sub}>Turn on location to see communities around you.</TText>
          <TouchableOpacity onPress={() => loadNearby(true)}><TText fontFamily={F.b} fontSize={13} color={c.accentText}>Retry</TText></TouchableOpacity>
        </XStack>
      ) : (
        <FlatList
          horizontal
          data={rowCommunities}
          keyExtractor={(x) => x.id || x.key}
          renderItem={({ item }) => <CommunityChip item={item} />}
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -18 }}
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 10, paddingTop: 2 }}
          ListEmptyComponent={<TText fontFamily={F.r} fontSize={13} color={c.sub}>No communities found around you yet — search for yours.</TText>}
        />
      )}
      {!!home && <Title top={10} size={18}>{`Posts in ${home.name}`}</Title>}
    </YStack>
  );

  // Posts sit right at the top; communities live under "My community"
  const header = (
    <YStack paddingHorizontal={18}>
      <XStack alignItems="center" justifyContent="space-between" marginTop={8} marginBottom={12}>
        <TText fontFamily={F.b} fontSize={24} color={c.text} letterSpacing={-0.5}>Posts</TText>
        <TouchableOpacity onPress={() => navigation.navigate("SavedPostsScreen")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <XStack alignItems="center" gap={4}>
            <BookmarkSimple size={14} color={c.accentText} weight="fill" />
            <TText fontFamily={F.m} fontSize={13} color={c.accentText}>Saved</TText>
          </XStack>
        </TouchableOpacity>
      </XStack>
      <Segmented
        value={tab}
        onChange={(k) => switchTab(k)}
        options={[
          { key: "foryou" as Tab, label: "For you" },
          { key: "following" as Tab, label: "Following" },
          { key: "mine" as Tab, label: "My community" },
        ]}
      />
      {tab === "mine" && communitiesBlock}
      <YStack height={14} />
    </YStack>
  );

  // For you = posts + automated news, newest first
  type FeedItem = { kind: "post"; post: Post; at: number } | { kind: "news"; news: NewsItem; at: number };
  const feedItems: FeedItem[] = tab === "foryou"
    ? [
        ...posts.map((p) => ({ kind: "post" as const, post: p, at: new Date(p.created_at).getTime() })),
        ...news.map((n) => ({ kind: "news" as const, news: n, at: new Date(n.published_at).getTime() })),
      ].sort((x, y) => y.at - x.at)
    : posts.map((p) => ({ kind: "post" as const, post: p, at: new Date(p.created_at).getTime() }));

  const empty = feedLoading ? (
    <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />
  ) : feedError ? (
    <EmptyState icon="wifi-off" title="Couldn't load posts" body={feedError} action="Try again" onAction={() => loadPosts(true)} />
  ) : tab === "following" ? (
    mine.length ? (
      <EmptyState icon="edit-3" title="No posts yet" body="Be the first to share an update, ask a question or post a safety tip in the communities you follow." action="Create a post" onAction={onCompose} />
    ) : (
      <EmptyState icon="users" title="Follow your first community" body="Posts from the communities you join appear here. Join the areas where you live, work or study." action="Find a community" onAction={() => navigation.navigate("CommunitySearchScreen")} />
    )
  ) : tab === "mine" ? (
    home ? (
      <EmptyState icon="edit-3" title={`Nothing in ${home.name} yet`} body="Share what's happening where you live — power, security or safety." action="Create a post" onAction={onCompose} />
    ) : (
      <YStack height={20} />
    )
  ) : (
    <EmptyState icon="globe" title="Nothing here yet" body="Posts from communities everywhere and Strompulse News updates will show here." />
  );

  if (!fontsReady) {
    return <YStack flex={1} backgroundColor={c.pageBg} justifyContent="center" alignItems="center"><ActivityIndicator color={GREEN} /></YStack>;
  }

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <FreshHeader onMenu={menu.open} />
        <FlatList
          data={feedItems}
          keyExtractor={(it) => (it.kind === "news" ? `n-${it.news.id}` : it.post.id)}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <YStack paddingHorizontal={18}>
              {item.kind === "news"
                ? <NewsCard item={item.news} actions={actions} navigation={navigation} horizontalPadding={18} />
                : <PostCard post={item.post} actions={actions} navigation={navigation} horizontalPadding={18} />}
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
      {menu.element}
    </YStack>
  );
};

export default CommunityHubScreen;
