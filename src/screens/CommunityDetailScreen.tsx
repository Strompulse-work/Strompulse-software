// src/screens/CommunityDetailScreen.tsx — one community: join/leave, filters, pinned guidelines, posts
// Params: { communityId?: string, community?: Community, name?: string }
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, Alert, ScrollView, Share,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import {
  Community, Coords, Post, PostCategory, FeedSort, CATEGORIES, ensureCommunity, getCommunity, joinCommunity, leaveCommunity,
  setCommunityAlerts, loadFeed, getMyCoords, onCommunitiesChanged, communityErrorMessage, distanceLabel, compactCount, TIER_LABEL,
} from "../utils/communities";
import { SkeletonCards, SkeletonFeed } from "../components/Skeleton";
import { useCColors, GREEN, CommunityIcon, Chip, ComposeFab, EmptyState, Skyline } from "../components/community/ui";
import PostCard, { usePostActions, usePostSync } from "../components/community/PostCard";
import { BackButton } from "../components/BackButton";
import SharePostSheet from "../components/community/SharePostSheet";

const PAGE = 15;
const SORTS: { id: FeedSort; label: string; icon: string }[] = [
  { id: "hot", label: "Top", icon: "trending-up" },
  { id: "new", label: "New", icon: "clock" },
  { id: "top", label: "Most liked", icon: "heart" },
];

const CommunityDetailScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const actions = usePostActions(navigation);
  const draft: Community | undefined = route.params?.community;

  const [id, setId] = useState<string | null>(route.params?.communityId || draft?.id || null);
  const [comm, setComm] = useState<Community | null>(draft || null);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Share this city community to people and groups inside Strompulse (or other apps)
  const [sharing, setSharing] = useState(false);

  const [category, setCategory] = useState<PostCategory | null>(null);
  const [sort, setSort] = useState<FeedSort>("hot");
  const [posts, setPosts] = useState<Post[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const reqId = useRef(0);

  usePostSync(setPosts);

  const loadPosts = useCallback(async (cid: string, reset: boolean, opts?: { category?: PostCategory | null; sort?: FeedSort }) => {
    const cat = opts && "category" in opts ? opts.category : category;
    const s = opts?.sort || sort;
    const r = ++reqId.current;
    if (reset) setFeedLoading(true); else setLoadingMore(true);
    try {
      const rows = await loadFeed({ mode: "community", communityId: cid, category: cat, sort: s, offset: reset ? 0 : posts.length, limit: PAGE });
      if (r !== reqId.current) return;
      setPosts((prev) => (reset ? rows : [...prev, ...rows.filter((x) => !prev.some((p) => p.id === x.id))]));
      setHasMore(rows.length === PAGE);
    } catch {} finally {
      if (r === reqId.current) { setFeedLoading(false); setLoadingMore(false); }
    }
  }, [category, sort, posts.length]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const here = await getMyCoords(false);
      setCoords(here);
      const cid = id || (draft ? await ensureCommunity(draft) : null);
      if (!cid) throw new Error("not_found");
      setId(cid);
      const fresh = await getCommunity(cid, here);
      if (!fresh) throw new Error("not_found");
      setComm(fresh);
      if (fresh.is_member) await loadPosts(cid, true);
      else setPosts([]);
    } catch (e) {
      setError(communityErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [id, draft]);

  useEffect(() => { load(); }, []);
  useEffect(() => onCommunitiesChanged(() => { if (id) getCommunity(id, coords).then((x) => x && setComm(x)).catch(() => {}); if (id && comm?.is_member) loadPosts(id, true); }), [id, coords, comm?.is_member, category, sort]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const onJoin = async () => {
    if (!comm) return;
    setBusy(true);
    try {
      const r = await joinCommunity({ ...comm, id: id || comm.id });
      setId(r.id);
      setComm((x) => (x ? { ...x, id: r.id, is_member: true, member_count: r.member_count, notify_alerts: true } : x));
      loadPosts(r.id, true);
    } catch (e) {
      Alert.alert("Couldn't join", communityErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onLeave = () => {
    if (!comm || !id) return;
    Alert.alert(`Leave ${comm.name}?`, "You won't see its posts in your Joined feed or be able to post there.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave", style: "destructive",
        onPress: async () => {
          try {
            const n = await leaveCommunity(id);
            setComm((x) => (x ? { ...x, is_member: false, member_count: n } : x));
            setPosts([]);
          } catch (e) {
            Alert.alert("Couldn't leave", communityErrorMessage(e));
          }
        },
      },
    ]);
  };

  const toggleAlerts = async () => {
    if (!comm || !id) return;
    const next = !comm.notify_alerts;
    setComm({ ...comm, notify_alerts: next });
    try { await setCommunityAlerts(id, next); } catch { setComm({ ...comm }); }
  };

  const openMenu = () => {
    if (!comm) return;
    actions.showSheet({
      title: comm.name,
      subtitle: TIER_LABEL[comm.tier],
      options: [
        ...(comm.is_member
          ? [
              { label: comm.notify_alerts ? "Turn off post notifications" : "Turn on post notifications", icon: comm.notify_alerts ? "bell-off" : "bell", hint: comm.notify_alerts ? "You get a notification for every new post here" : "You won't be notified about new posts here", onPress: toggleAlerts },
            ]
          : []),
        { label: "Share community", icon: "send", hint: "Send it to people and groups on Strompulse", onPress: () => setSharing(true) },
        { label: "Invite people", icon: "user-plus", hint: "Share this community outside Strompulse", onPress: () => Share.share({ message: `Join the ${comm.name} community on Strompulse — what's happening in the city, power, security and safety. Get the app: https://strompulse.com/?community=${id}` }).catch(() => {}) },
        { label: "STROMER guidelines", icon: "book-open", onPress: () => navigation.navigate("StromerGuidelinesScreen") },
        ...(comm.is_member ? [{ label: "Leave community", icon: "log-out", destructive: true, onPress: onLeave }] : []),
      ],
    });
  };

  const changeCategory = (cat: PostCategory | null) => { setCategory(cat); if (id) loadPosts(id, true, { category: cat }); };
  const changeSort = () => {
    actions.showSheet({
      title: "Sort posts",
      options: SORTS.map((s) => ({ label: s.label + (s.id === sort ? "  ✓" : ""), icon: s.icon, onPress: () => { setSort(s.id); if (id) loadPosts(id, true, { sort: s.id }); } })),
    });
  };

  const title = comm?.name || route.params?.name || "Community";
  const sortLabel = SORTS.find((s) => s.id === sort)!.label;

  const header = comm ? (
    <YStack>
      {/* Community card */}
      <YStack marginHorizontal={16} backgroundColor={c.cardBg} borderRadius={24} borderWidth={1} borderColor={c.divider} overflow="hidden" marginBottom={14}>
        <YStack height={56} backgroundColor={c.greenSoft} justifyContent="flex-end"><Skyline height={56} /></YStack>
        <YStack padding={16} paddingTop={0}>
          <XStack alignItems="flex-end" justifyContent="space-between" marginTop={-26} marginBottom={10}>
            <YStack borderRadius={30} borderWidth={3} borderColor={c.cardBg}><CommunityIcon tier={comm.tier} size={56} /></YStack>
            {comm.is_member ? (
              <TouchableOpacity onPress={onLeave}>
                <XStack alignItems="center" gap={5} borderWidth={1.5} borderColor={GREEN} borderRadius={14} paddingHorizontal={14} paddingVertical={7}>
                  <Feather name="check" size={13} color={GREEN} />
                  <TText fontFamily="Chirp-Bold" fontSize={13} color={GREEN}>Joined</TText>
                </XStack>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={onJoin} disabled={busy}>
                <GXStack alignItems="center" gap={5} backgroundColor={GREEN} borderRadius={14} paddingHorizontal={18} paddingVertical={8}>
                  {busy ? <ActivityIndicator size="small" color="#FFF" /> : <Feather name="plus" size={14} color="#FFF" />}
                  <TText fontFamily="Chirp-Bold" fontSize={13} color="#FFF">Join</TText>
                </GXStack>
              </TouchableOpacity>
            )}
          </XStack>
          <TText fontFamily="Chirp-Heavy" fontSize={20} color={c.text}>{comm.name}</TText>
          <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginTop={2}>
            {compactCount(comm.member_count)} member{comm.member_count === 1 ? "" : "s"} · {compactCount(comm.post_count)} posts{comm.distance_km != null ? ` · ${distanceLabel(comm.distance_km)}` : ""}
          </TText>
          <XStack alignItems="center" gap={6} marginTop={8}>
            <YStack backgroundColor={c.soft} paddingHorizontal={8} paddingVertical={3} borderRadius={8}>
              <TText fontFamily="Chirp-Bold" fontSize={10} color={c.sub}>{comm.region || TIER_LABEL[comm.tier]}</TText>
            </YStack>
            {!!comm.country && <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} numberOfLines={1} flex={1}>{[comm.city !== comm.name ? comm.city : null, comm.country].filter(Boolean).join(", ")}</TText>}
          </XStack>
          <TText fontFamily="Chirp-Medium" fontSize={12.5} color={c.text} marginTop={10} lineHeight={18}>
            A community for people in and around {comm.name} to talk about what's happening: electricity, security, safety and everything else.
          </TText>
        </YStack>
      </YStack>

      {comm.is_member ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 12 }}>
            <Chip label="All posts" icon="layers" active={category === null} onPress={() => changeCategory(null)} />
            {CATEGORIES.map((x) => <Chip key={x.id} label={x.label} icon={x.icon} color={x.color} active={category === x.id} onPress={() => changeCategory(x.id)} />)}
          </ScrollView>
          <XStack alignItems="center" justifyContent="space-between" paddingHorizontal={20} marginBottom={10}>
            <TouchableOpacity onPress={changeSort}>
              <XStack alignItems="center" gap={4}>
                <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text}>{sortLabel}</TText>
                <Feather name="chevron-down" size={15} color={c.text} />
              </XStack>
            </TouchableOpacity>
          </XStack>
          {/* Pinned guidelines */}
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("StromerGuidelinesScreen")} style={{ marginHorizontal: 16, marginBottom: 12 }}>
            <XStack backgroundColor={c.greenSoft} borderRadius={18} borderWidth={1} borderColor={c.isDarkMode ? "rgba(16,190,126,0.3)" : "#A7F3D0"} padding={14} alignItems="center" gap={12}>
              <YStack flex={1}>
                <XStack alignItems="center" gap={5} marginBottom={3}>
                  <Feather name="bookmark" size={11} color={GREEN} />
                  <TText fontFamily="Chirp-Bold" fontSize={10.5} color={GREEN}>Pinned by Strompulse</TText>
                </XStack>
                <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text}>{comm.name} Community Guidelines</TText>
                <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginTop={2}>Read this before posting. Keep discussions respectful, relevant and helpful.</TText>
              </YStack>
              <Feather name="chevron-right" size={18} color={c.sub} />
            </XStack>
          </TouchableOpacity>
        </>
      ) : (
        <YStack marginHorizontal={16} backgroundColor={c.cardBg} borderRadius={22} borderWidth={1} borderColor={c.divider} padding={22} alignItems="center">
          <YStack width={56} height={56} borderRadius={28} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center" marginBottom={12}>
            <Feather name="lock" size={22} color={GREEN} />
          </YStack>
          <TText fontFamily="Chirp-Heavy" fontSize={16} color={c.text} textAlign="center">Join to see what's happening</TText>
          <TText fontFamily="Chirp-Medium" fontSize={13} color={c.sub} textAlign="center" marginTop={4} lineHeight={19}>
            {comm.post_count ? `${comm.post_count} post${comm.post_count === 1 ? "" : "s"}` : "Posts"} in {comm.name} are visible to members. Joining is free.
          </TText>
          <TouchableOpacity onPress={onJoin} disabled={busy} style={{ marginTop: 16, alignSelf: "stretch" }}>
            <GXStack backgroundColor={GREEN} borderRadius={14} paddingVertical={13} justifyContent="center" alignItems="center" gap={8}>
              {busy ? <ActivityIndicator color="#FFF" /> : <Feather name="users" size={15} color="#FFF" />}
              <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">Join {comm.name}</TText>
            </GXStack>
          </TouchableOpacity>
        </YStack>
      )}
    </YStack>
  ) : null;

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 4 }} />
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={16} color={c.text} numberOfLines={1} marginHorizontal={12}>{title}</TText>
          <TouchableOpacity onPress={() => setSharing(true)} disabled={!comm?.id} accessibilityLabel="Share community" style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider, marginRight: 8 }}>
            <Feather name="send" size={19} color={c.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={openMenu} disabled={!comm} style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider }}>
            <Feather name="more-horizontal" size={20} color={c.text} />
          </TouchableOpacity>
        </XStack>

        {loading ? (
          <YStack><SkeletonCards count={1} height={210} /><SkeletonFeed count={2} /></YStack>
        ) : error && !comm ? (
          <EmptyState icon="wifi-off" title="Couldn't open this community" body={error} action="Try again" onAction={() => { setLoading(true); load(); }} />
        ) : (
          <FlatList
            data={comm?.is_member ? posts : []}
            keyExtractor={(p) => p.id}
            ListHeaderComponent={header}
            renderItem={({ item }) => (
              <YStack paddingHorizontal={16}>
                <PostCard post={item} actions={actions} navigation={navigation} showCommunity={false} horizontalPadding={16} />
              </YStack>
            )}
            ListEmptyComponent={
              comm?.is_member ? (
                feedLoading ? <SkeletonFeed count={2} /> : (
                  <EmptyState icon="edit-3" title={category ? "No posts in this category yet" : "No posts yet"} body={`Start the conversation in ${comm.name}.`} action="Create a post" onAction={() => navigation.navigate("CreatePostScreen", { communityId: id })} />
                )
              ) : null
            }
            ListFooterComponent={loadingMore ? <ActivityIndicator color={GREEN} style={{ marginVertical: 16 }} /> : null}
            onEndReached={() => { if (id && comm?.is_member && hasMore && !loadingMore && !feedLoading && posts.length) loadPosts(id, false); }}
            onEndReachedThreshold={0.4}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
            contentContainerStyle={{ paddingBottom: 120 }}
            showsVerticalScrollIndicator
          />
        )}
      </SafeAreaView>
      {comm?.is_member && id && <ComposeFab aboveTabBar={false} onPress={() => navigation.navigate("CreatePostScreen", { communityId: id })} />}
      {actions.sheets}
      <SharePostSheet post={null} community={sharing && comm?.id ? comm : null} onClose={() => setSharing(false)} navigation={navigation} />
    </YStack>
  );
};

export default CommunityDetailScreen;
