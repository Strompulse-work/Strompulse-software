// src/screens/CommunityHubScreen.tsx — the "Information" tab
// Talk about anything in Nigeria: power, security, sports (Premier League, La Liga…), music, politics…
//   All posts     everyone's posts + Strompulse News, newest first ("What's on your mind?" at the top)
//   Trending      what Nigeria is talking about right now — mostly Strompulse News, ranked by engagement
//   Communities   city communities (Ibadan, Ife, Osogbo…): My community · Other communities
// Like X: the top part ("What's on your mind?" + the tabs) slides away with the tab bar when you
// scroll down and comes back when you scroll up. The + button always stays bottom-right.
import TabSafeArea from "../components/TabSafeArea";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  StatusBar, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, Alert, Animated, View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack, GradientFill } from "../components/GreenGradient";
import { useFocusEffect } from "@react-navigation/native";
import {
  Community, Coords, Post, getMyCoords, getNearbyCommunities, myCommunities, joinCommunity,
  loadFeed, onCommunitiesChanged, onPostChanged, communityErrorMessage, distanceLabel, compactCount,
  getHomeCommunity, setHomeCommunity, suggestHomeCommunity,
} from "../utils/communities";
import { useCColors, CommunityIcon, EmptyState, Avatar, ComposeFab } from "../components/community/ui";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { FreshHeader, Title, SeeAll, Segmented, useFreshMenu } from "../components/fresh";
import { MagnifyingGlass, Check, Plus, MapPin, House, BookmarkSimple, PencilSimple, Image as ImageIcon, Fire, UsersThree } from "phosphor-react-native";
import PostCard, { usePostActions, usePostSync, NewsCard, RepostedBy } from "../components/community/PostCard";
import { loadNews, NewsItem, onNewsChanged, patchNewsList } from "../utils/news";
import { Repost, loadReposts, patchReposts } from "../utils/reposts";
import { SkeletonFeed, SkeletonGroup, Sk } from "../components/Skeleton";
import { getMyUserId } from "../utils/chat";
import { showTabBar, tabBarHidden, tabBarScrollFor } from "../utils/tabBarScroll";
import { useAdverts, AdCard } from "../components/AdCard";
import { LinearGradient } from "expo-linear-gradient";
import { Play, CaretRight } from "phosphor-react-native";

const onTabScroll = tabBarScrollFor("Information");

const PAGE = 15;
type Tab = "all" | "trending" | "communities";
type CommView = "mine" | "other";

const byNewest = (a: Post, b: Post) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
const NIGERIA_KEY = "country-ng";

// Trending: engagement, cooled down by age (last 7 days)
const hoursAgo = (iso: string) => Math.max(0, (Date.now() - new Date(iso).getTime()) / 3600000);
const heat = (engagement: number, iso: string) => (engagement + 1) / Math.pow(hoursAgo(iso) + 2, 1.3);

const CommunityHubScreen = ({ navigation }: any) => {
  const c = useCColors();
  const fontsReady = useFreshFonts();
  const menu = useFreshMenu(navigation);
  const actions = usePostActions(navigation);
  const { ads, hide: hideAd } = useAdverts("feed");

  const [me, setMe] = useState<{ id: string | null; name: string }>({ id: null, name: "You" });
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locationOff, setLocationOff] = useState(false);
  const [nearby, setNearby] = useState<Community[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [mine, setMine] = useState<Community[]>([]);
  const [home, setHome] = useState<Community | null>(null);
  const [homeLoaded, setHomeLoaded] = useState(false);
  const [settingHome, setSettingHome] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("all");
  const [commView, setCommView] = useState<CommView>("mine");
  // A shorter list may not scroll at all, so changing the view brings the bars back
  useEffect(() => showTabBar(), [tab, commView]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [reposts, setReposts] = useState<Repost[]>([]);
  const reqId = useRef(0);
  // Height of the sliding top part, measured on layout
  const [topH, setTopH] = useState(170);
  // "All posts" mixes two server feeds, so it keeps a page offset for each
  const allOffsets = useRef({ joined: 0, other: 0 });

  usePostSync(setPosts);
  useEffect(() => onNewsChanged((id, patch) => { setNews((prev) => patchNewsList(prev, id, patch)); setReposts((prev) => patchReposts(prev, id, patch)); }), []);
  useEffect(() => onPostChanged((id, patch) => setReposts((prev) => patchReposts(prev, id, patch))), []);
  useEffect(() => {
    getMyUserId().then((id) => setMe((p) => ({ ...p, id })));
    AsyncStorage.getItem("global_name").then((n) => n && setMe((p) => ({ ...p, name: n })));
  }, []);

  // ---------- communities (cities) ----------
  const loadMine = useCallback(async (near?: Coords | null) => {
    try { setMine((await myCommunities(near)).filter((m) => m.tier === "city")); } catch {}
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
      try { setNearby((await getNearbyCommunities(here, force)).filter((n) => n.tier === "city")); } catch {}
    }
    setNearbyLoading(false);
    loadMine(here);
    return here;
  }, []);

  // ---------- feeds ----------
  const loadPosts = useCallback(async (reset: boolean, opts?: { tab?: Tab; view?: CommView; near?: Coords | null; home?: Community | null }) => {
    const t = opts?.tab ?? tab;
    const v = opts?.view ?? commView;
    const near = opts?.near ?? coords;
    const h = opts && "home" in opts ? opts.home : home;
    const id = ++reqId.current;
    if (reset) { setFeedLoading(true); setFeedError(null); } else setLoadingMore(true);
    try {
      let rows: Post[] = [];
      let more = false;
      if (t === "all") {
        if (reset) {
          allOffsets.current = { joined: 0, other: 0 };
          loadNews({ limit: 60 }).then((n) => { if (id === reqId.current) setNews(n); });
          loadReposts(null, 30).then((r) => { if (id === reqId.current) setReposts(r); }).catch(() => {});
        }
        const off = allOffsets.current;
        const [a, b] = await Promise.all([
          loadFeed({ mode: "joined", sort: "new", offset: off.joined, limit: PAGE, near }).catch(() => [] as Post[]),
          loadFeed({ mode: "other", sort: "new", offset: off.other, limit: PAGE, near }),
        ]);
        allOffsets.current = { joined: off.joined + a.length, other: off.other + b.length };
        rows = [...a, ...b].sort(byNewest);
        more = a.length === PAGE || b.length === PAGE;
      } else if (t === "trending") {
        // One page: the hottest posts and news of the week
        const [n, a, b] = await Promise.all([
          loadNews({ limit: 60 }).catch(() => [] as NewsItem[]),
          loadFeed({ mode: "joined", sort: "top", offset: 0, limit: 30, near }).catch(() => [] as Post[]),
          loadFeed({ mode: "other", sort: "top", offset: 0, limit: 30, near }).catch(() => [] as Post[]),
        ]);
        if (id === reqId.current) setNews(n);
        rows = [...a, ...b].filter((p) => hoursAgo(p.created_at) < 24 * 7);
        more = false;
      } else if (v === "mine") {
        // My community: posts in my city community, plus my own posts
        if (!h?.id) { rows = []; more = false; }
        else {
          const [inCity, minePosts] = await Promise.all([
            loadFeed({ mode: "community", communityId: h.id, sort: "new", offset: reset ? 0 : posts.length, limit: PAGE, near }),
            reset && me.id ? loadFeed({ mode: "user", userId: me.id, sort: "new", offset: 0, limit: PAGE, near }).catch(() => [] as Post[]) : Promise.resolve([] as Post[]),
          ]);
          rows = [...inCity, ...minePosts].sort(byNewest);
          more = inCity.length === PAGE;
        }
      } else {
        // Other communities: posts from city communities I'm not in
        rows = (await loadFeed({ mode: "other", sort: "new", offset: reset ? 0 : posts.length, limit: PAGE, near }))
          .filter((p) => p.community_tier === "city" && p.community_id !== h?.id);
        more = rows.length > 0;
      }
      if (id !== reqId.current) return;
      setPosts((prev) => {
        const merged = reset ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))];
        const seen = new Set<string>();
        return merged.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
      });
      setHasMore(more);
    } catch (e) {
      if (id === reqId.current) setFeedError(communityErrorMessage(e));
    } finally {
      if (id === reqId.current) { setFeedLoading(false); setLoadingMore(false); }
    }
  }, [tab, commView, posts.length, coords, home, me.id]);

  useEffect(() => {
    (async () => {
      const [here, h] = await Promise.all([loadNearby(), loadHome()]);
      loadPosts(true, { near: here, home: h });
    })();
  }, []);

  useEffect(() => onCommunitiesChanged(async () => {
    loadMine(coords);
    const h = await loadHome();
    loadPosts(true, { home: h });
  }), [coords, tab, commView]);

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
  const switchView = (v: CommView) => {
    if (v === commView) return;
    setCommView(v);
    setPosts([]);
    loadPosts(true, { view: v });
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
  const findCity = (pickHome = false) => navigation.navigate("CommunitySearchScreen", { pickHome });

  const suggestion = suggestHomeCommunity(nearby);
  const applySuggestion = async () => {
    if (!suggestion) { findCity(true); return; }
    setSettingHome(true);
    try {
      const saved = await setHomeCommunity(suggestion);
      setHome(saved);
      loadPosts(true, { home: saved });
    } catch (e) {
      Alert.alert("Couldn't set your community", communityErrorMessage(e));
    } finally {
      setSettingHome(false);
    }
  };

  // Posting: to everyone, or straight into my city community on that tab
  const compose = (extra?: any) => {
    if (tab === "communities" && commView === "mine") {
      if (!home?.id) { findCity(true); return; }
      navigation.navigate("CreatePostScreen", { communityId: home.id, ...extra });
      return;
    }
    navigation.navigate("CreatePostScreen", extra);
  };

  // ---------- pieces ----------
  // "What's on your mind?" — tap to write; the picture icon and Post open the same composer
  const Composer = ({ hint }: { hint: string }) => (
    <XStack marginTop={6} backgroundColor={c.cardBg} borderRadius={24} paddingVertical={10} paddingLeft={10} paddingRight={10} alignItems="center" gap={10} {...c.shadow}>
      {/* My community profile: my posts, reposts and numbers */}
      <TouchableOpacity activeOpacity={0.8} disabled={!me.id} accessibilityLabel="My community profile" onPress={() => navigation.navigate("UserProfileScreen", { userId: me.id, name: me.name })}>
        <Avatar name={me.name} userId={me.id || undefined} size={40} />
      </TouchableOpacity>
      <YStack width={1} height={26} backgroundColor={c.divider} />
      <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.7} onPress={() => compose()}>
        <TText fontFamily={F.r} fontSize={14.5} color={c.sub} numberOfLines={1}>{hint}</TText>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => compose()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <ImageIcon size={22} color={c.accentText} weight="regular" />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => navigation.navigate("SavedPostsScreen")} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}>
        <BookmarkSimple size={21} color={c.accentText} weight="regular" />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => compose()} activeOpacity={0.85}>
        <XStack height={36} paddingHorizontal={16} borderRadius={18} alignItems="center" overflow="hidden">
          <GradientFill radius={18} />
          <TText fontFamily={F.b} fontSize={13.5} color="#FFF">Post</TText>
        </XStack>
      </TouchableOpacity>
    </XStack>
  );

  const CityChip = ({ item }: { item: Community }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={() => openCommunity(item)}>
      <XStack height={58} alignItems="center" gap={10} backgroundColor={c.cardBg} borderRadius={29} paddingLeft={7} paddingRight={8} marginRight={10} {...c.shadow}>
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

  const SearchCity = () => (
    <TouchableOpacity activeOpacity={0.85} onPress={() => findCity(false)} style={{ marginTop: 12 }}>
      <XStack backgroundColor={c.cardBg} borderWidth={1.5} borderColor={GREEN} borderRadius={26} height={50} paddingHorizontal={16} alignItems="center" gap={10} {...c.shadow}>
        <MagnifyingGlass size={19} color={c.accentText} weight="bold" />
        <TText flex={1} fontFamily={F.r} fontSize={14.5} color={c.sub}>Search a city community — Ife, Osogbo…</TText>
      </XStack>
    </TouchableOpacity>
  );

  // My city community card — members, change
  const HomeCard = () => {
    if (!homeLoaded) return null;
    if (home) {
      return (
        <TouchableOpacity activeOpacity={0.9} onPress={() => openCommunity(home)} style={{ marginTop: 12 }}>
          <XStack backgroundColor={c.cardBg} borderRadius={26} padding={12} alignItems="center" gap={12} borderWidth={1.5} borderColor={GREEN} {...c.shadow}>
            <YStack>
              <CommunityIcon tier={home.tier} size={48} />
              <YStack position="absolute" bottom={-2} right={-2} width={20} height={20} borderRadius={10} backgroundColor={GREEN} borderWidth={2} borderColor={c.cardBg} justifyContent="center" alignItems="center">
                <House size={10} color="#FFF" weight="fill" />
              </YStack>
            </YStack>
            <YStack flex={1}>
              <TText fontFamily={F.r} fontSize={11.5} color={c.sub}>My community</TText>
              <TText fontFamily={F.b} fontSize={16} color={c.text} numberOfLines={1}>{home.name}</TText>
              <TText fontFamily={F.r} fontSize={11.5} color={c.sub} numberOfLines={1}>
                {compactCount(home.member_count || 0)} member{home.member_count === 1 ? "" : "s"}{home.region ? ` · ${home.region}` : ""}
              </TText>
            </YStack>
            <TouchableOpacity onPress={() => findCity(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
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
      <YStack marginTop={12} backgroundColor={c.cardBg} borderRadius={26} padding={16} gap={10} {...c.shadow}>
        <XStack alignItems="center" gap={10}>
          <YStack width={42} height={42} borderRadius={21} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
            <House size={20} color={c.accentText} weight="duotone" />
          </YStack>
          <YStack flex={1}>
            <TText fontFamily={F.b} fontSize={15.5} color={c.text}>Join your city's community</TText>
            <TText fontFamily={F.r} fontSize={12.5} color={c.sub}>Talk with people in your city. You can change it whenever you move.</TText>
          </YStack>
        </XStack>
        <XStack gap={8}>
          {suggestion && (
            <TouchableOpacity style={{ flex: 1 }} onPress={applySuggestion} disabled={settingHome} activeOpacity={0.85}>
              <GXStack height={44} borderRadius={22} backgroundColor={c.primary} alignItems="center" justifyContent="center" gap={6} paddingHorizontal={10}>
                {settingHome ? <ActivityIndicator size="small" color={c.onPrimary} /> : (
                  <>
                    <MapPin size={14} color={c.onPrimary} weight="fill" />
                    <TText fontFamily={F.b} fontSize={13} color={c.onPrimary} numberOfLines={1}>Join {suggestion.name}</TText>
                  </>
                )}
              </GXStack>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={{ flex: suggestion ? 0 : 1 }} onPress={() => findCity(true)} activeOpacity={0.85}>
            <XStack height={44} borderRadius={22} backgroundColor={c.soft} alignItems="center" justifyContent="center" gap={6} paddingHorizontal={16}>
              <MagnifyingGlass size={14} color={c.text} weight="bold" />
              <TText fontFamily={F.b} fontSize={13} color={c.text}>{suggestion ? "Other city" : "Find my city"}</TText>
            </XStack>
          </TouchableOpacity>
        </XStack>
      </YStack>
    );
  };

  const otherCities = [
    ...mine.filter((m) => m.id !== home?.id && m.key !== NIGERIA_KEY),
    ...nearby.filter((n) => n.key !== NIGERIA_KEY && n.id !== home?.id && !mine.some((m) => m.key === n.key || (n.id && m.id === n.id))),
  ];

  const communitiesBlock = (
    <YStack>
      <XStack marginTop={12} gap={8}>
        {([["mine", "My community"], ["other", "Other communities"]] as const).map(([k, label]) => {
          const on = commView === k;
          return (
            <TouchableOpacity key={k} onPress={() => switchView(k)} activeOpacity={0.85}>
              <XStack height={36} paddingHorizontal={14} borderRadius={18} alignItems="center" overflow="hidden" borderWidth={on ? 0 : 1} borderColor={c.divider} backgroundColor={on ? undefined : c.cardBg}>
                {on && <GradientFill radius={18} />}
                <TText fontFamily={on ? F.b : F.m} fontSize={13} color={on ? "#FFF" : c.text}>{label}</TText>
              </XStack>
            </TouchableOpacity>
          );
        })}
      </XStack>

      {commView === "mine" ? (
        <>
          {HomeCard()}
          {SearchCity()}
          {!!home && <Title top={16} size={18}>{`Posts in ${home.name}`}</Title>}
        </>
      ) : (
        <>
          {SearchCity()}
          <Title top={16} size={18} right={<SeeAll onPress={() => findCity(false)} />}>Other city communities</Title>
          {nearbyLoading && !otherCities.length ? (
            <SkeletonGroup style={{ flexDirection: "row", gap: 10 }}><Sk w={180} h={58} r={29} /><Sk w={180} h={58} r={29} /></SkeletonGroup>
          ) : locationOff && !otherCities.length ? (
            <XStack backgroundColor={c.cardBg} borderRadius={24} paddingHorizontal={14} paddingVertical={12} alignItems="center" gap={10} {...c.shadow}>
              <MapPin size={18} color={c.accentText} weight="fill" />
              <TText flex={1} fontFamily={F.r} fontSize={13} color={c.sub}>Turn on location to see cities around you, or search one.</TText>
              <TouchableOpacity onPress={() => loadNearby(true)}><TText fontFamily={F.b} fontSize={13} color={c.accentText}>Retry</TText></TouchableOpacity>
            </XStack>
          ) : (
            <FlatList
              horizontal
              data={otherCities}
              keyExtractor={(x) => x.id || x.key}
              renderItem={({ item }) => <CityChip item={item} />}
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -18 }}
              contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 10, paddingTop: 2 }}
              ListEmptyComponent={<TText fontFamily={F.r} fontSize={13} color={c.sub}>No other cities yet — search for one.</TText>}
            />
          )}
          <Title top={10} size={18}>Posts from other communities</Title>
        </>
      )}
    </YStack>
  );

  const composerHint = tab === "communities" && commView === "mine" && home ? `What's happening in ${home.name}?` : "What's on your mind?";

  // Slides away with the tab bar (same scroll signal)
  const topBar = (
    <Animated.View
      onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))}
      style={{
        position: "absolute", top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: c.pageBg,
        transform: [{ translateY: tabBarHidden.interpolate({ inputRange: [0, 1], outputRange: [0, -topH] }) }],
      }}
    >
      <FreshHeader onMenu={menu.open} />
      <YStack paddingHorizontal={18} paddingBottom={10}>
        {Composer({ hint: composerHint })}
        <YStack marginTop={12}>
          <Segmented
            value={tab}
            onChange={(k) => switchTab(k)}
            options={[
              { key: "all" as Tab, label: "All posts" },
              { key: "trending" as Tab, label: "Trending", icon: (on: boolean) => <Fire size={14} color={on ? "#FFF" : c.sub} weight={on ? "fill" : "bold"} /> },
              { key: "communities" as Tab, label: "Communities", icon: (on: boolean) => <UsersThree size={14} color={on ? "#FFF" : c.sub} weight={on ? "fill" : "bold"} /> },
            ]}
          />
        </YStack>
        {/* Stromreels: news and videos from across Nigeria, full screen like TikTok */}
        <TouchableOpacity activeOpacity={0.88} onPress={() => navigation.navigate("ReelsScreen", { tab: "reels" })} style={{ marginTop: 10 }} accessibilityLabel="Open Stromreels">
          <XStack height={52} borderRadius={26} overflow="hidden" alignItems="center" paddingLeft={6} paddingRight={14} gap={10}>
            <LinearGradient colors={["#0B0F0D", "#0E5C3F", "#10BE7E"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
            <YStack width={40} height={40} borderRadius={20} backgroundColor="#FF2D55" justifyContent="center" alignItems="center">
              <Play size={18} color="#FFF" weight="fill" />
            </YStack>
            <YStack flex={1}>
              <TText fontFamily={F.b} fontSize={15} color="#FFF">Stromreels</TText>
              <TText fontFamily={F.r} fontSize={11.5} color="rgba(255,255,255,0.8)" numberOfLines={1}>Watch news and videos of what's happening in Nigeria</TText>
            </YStack>
            <CaretRight size={16} color="#FFF" weight="bold" />
          </XStack>
        </TouchableOpacity>
      </YStack>
    </Animated.View>
  );

  const header = (
    <YStack paddingHorizontal={18}>
      {tab === "trending" && (
        <TText fontFamily={F.r} fontSize={12.5} color={c.sub} marginTop={4}>What Nigeria is talking about right now — the most liked, shared and discussed this week.</TText>
      )}
      {tab === "communities" && communitiesBlock}
      <YStack height={12} />
    </YStack>
  );

  // Feed rows: posts, news and (in All posts) a sponsored card after the 3rd item
  type FeedItem =
    | { kind: "post"; post: Post; at: number; score: number; by?: RepostedBy }
    | { kind: "news"; news: NewsItem; at: number; score: number; by?: RepostedBy }
    | { kind: "ad"; ad: (typeof ads)[number]; at: number; score: number };
  let feedItems: FeedItem[];
  if (tab === "all" || tab === "trending") {
    const items: FeedItem[] = [
      ...posts.map((p) => ({ kind: "post" as const, post: p, at: new Date(p.created_at).getTime(), score: heat(p.like_count + 2 * p.comment_count + 3 * p.share_count + 3 * p.repost_count, p.created_at) })),
      ...news
        .filter((n) => tab === "all" || hoursAgo(n.published_at) < 24 * 7)
        // News gets a head start in Trending — it's mostly what Nigeria is talking about
        .map((n) => ({ kind: "news" as const, news: n, at: new Date(n.published_at).getTime(), score: heat(2 * n.like_count + 2 * n.comment_count + 3 * n.repost_count + 3, n.published_at) })),
    ];
    if (tab === "all") {
      // A repost brings the post or story back up, with "Taiwo reposted" above it (latest repost only)
      const done = new Set<string>();
      reposts.forEach((r) => {
        const target = (r.post || r.news)!;
        if (done.has(target.id)) return;
        done.add(target.id);
        const at = new Date(r.created_at).getTime();
        const by = { id: r.user_id, name: r.user_name, isMe: r.user_id === me.id };
        const i = items.findIndex((x) => (x.kind === "post" ? x.post.id : x.kind === "news" ? x.news.id : "") === target.id);
        const row: FeedItem = r.post ? { kind: "post", post: r.post, at, score: 0, by } : { kind: "news", news: r.news!, at, score: 0, by };
        if (i >= 0) items[i] = row; else items.push(row);
      });
    }
    feedItems = tab === "all" ? items.sort((x, y) => y.at - x.at) : items.sort((x, y) => y.score - x.score).slice(0, 40);
    if (tab === "all" && ads.length) {
      const at = Math.min(3, feedItems.length);
      feedItems.splice(at, 0, { kind: "ad", ad: ads[0], at: 0, score: 0 });
    }
  } else {
    feedItems = posts.map((p) => ({ kind: "post" as const, post: p, at: new Date(p.created_at).getTime(), score: 0 }));
  }

  const empty = feedLoading ? (
    <SkeletonFeed />
  ) : feedError ? (
    <EmptyState icon="wifi-off" title="Couldn't load posts" body={feedError} action="Try again" onAction={() => loadPosts(true)} />
  ) : tab === "communities" ? (
    commView === "mine" ? (
      home ? (
        <EmptyState icon="edit-3" title={`Nothing in ${home.name} yet`} body="Be the first to share what's happening in your city." action="Create a post" onAction={() => compose()} />
      ) : <YStack height={20} />
    ) : (
      <EmptyState icon="users" title="No posts from other cities yet" body="Search a city to see what people there are talking about." action="Search a city" onAction={() => findCity(false)} />
    )
  ) : tab === "trending" ? (
    <EmptyState icon="trending-up" title="Nothing trending yet" body="The most liked and shared posts and news of the week show here." />
  ) : (
    <EmptyState icon="globe" title="Nothing here yet" body="Posts from everyone on Strompulse and Strompulse News show here. Share what's on your mind!" action="Create a post" onAction={() => compose()} />
  );

  if (!fontsReady) {
    return <YStack flex={1} backgroundColor={c.pageBg} paddingTop={60}><SkeletonFeed /></YStack>;
  }

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <TabSafeArea>
        <View style={{ flex: 1, overflow: "hidden" }}>
        {topBar}
        <FlatList
          data={feedItems}
          keyExtractor={(it) => (it.kind === "news" ? `n-${it.news.id}` : it.kind === "ad" ? `ad-${it.ad.id}` : it.post.id)}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <YStack paddingHorizontal={18}>
              {item.kind === "news"
                ? <NewsCard item={item.news} actions={actions} navigation={navigation} horizontalPadding={18} repostedBy={item.by} />
                : item.kind === "ad"
                  ? <AdCard ad={item.ad} onHide={() => hideAd(item.ad.id)} />
                  : <PostCard post={item.post} actions={actions} navigation={navigation} horizontalPadding={18} repostedBy={item.by} />}
            </YStack>
          )}
          ListEmptyComponent={empty}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={GREEN} style={{ marginVertical: 16 }} /> : null}
          onEndReached={() => { if (hasMore && !loadingMore && !feedLoading && posts.length) loadPosts(false); }}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} progressViewOffset={topH} />}
          contentContainerStyle={{ paddingTop: topH, paddingBottom: 140 }}
          scrollIndicatorInsets={{ top: topH }}
          showsVerticalScrollIndicator
          onScroll={onTabScroll}
          scrollEventThrottle={16}
        />
        </View>
      </TabSafeArea>
      {/* + button: always there, even when the top and the tab bar slide away */}
      <ComposeFab onPress={() => compose()} />
      {actions.sheets}
      {menu.element}
    </YStack>
  );
};

export default CommunityHubScreen;
