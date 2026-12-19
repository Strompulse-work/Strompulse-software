// src/screens/UserProfileScreen.tsx — a person's community profile: numbers, posts and reposts
// (tap a name or avatar, or my own picture on the Information tab)
// Params: { userId: string, name?: string }
import React, { useCallback, useEffect, useState } from "react";
import { StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, Alert, RefreshControl } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import { Post, UserCard, UserStats, getUserCard, getUserStats, loadFeed, compactCount, onPostChanged, unblockUser, communityErrorMessage } from "../utils/communities";
import { useCColors, GREEN, Avatar, EmptyState } from "../components/community/ui";
import PostCard, { usePostActions, usePostSync, NewsCard } from "../components/community/PostCard";
import { Repost, loadReposts, patchReposts } from "../utils/reposts";
import { onNewsChanged } from "../utils/news";
import { Segmented } from "../components/fresh";
import { SkeletonProfile } from "../components/Skeleton";
import { BackButton } from "../components/BackButton";

type Row = { key: string; post?: Post; repost?: Repost };

const UserProfileScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const actions = usePostActions(navigation);
  const userId: string = route.params?.userId;
  const [card, setCard] = useState<UserCard | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [reposts, setReposts] = useState<Repost[]>([]);
  const [tab, setTab] = useState<"posts" | "reposts">("posts");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  usePostSync(setPosts);
  useEffect(() => onPostChanged((id, patch) => setReposts((prev) => patchReposts(prev, id, patch))), []);
  useEffect(() => onNewsChanged((id, patch) => setReposts((prev) => patchReposts(prev, id, patch))), []);

  const load = useCallback(async () => {
    try {
      const [u, p, s, r] = await Promise.all([
        getUserCard(userId),
        loadFeed({ mode: "user", userId, sort: "new", limit: 50 }).catch(() => []),
        getUserStats(userId).catch(() => null),
        loadReposts(userId, 50).catch(() => []),
      ]);
      setStats(s);
      setReposts(r);
      setCard(u);
      setPosts(p as Post[]);
    } catch {} finally {
      setLoading(false);
    }
  }, [userId]);
  useEffect(() => { load(); }, [load]);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const name = card?.display_name || route.params?.name || "Strompulse user";
  const since = card?.member_since ? new Date(card.member_since).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : null;

  const onUnblock = async () => {
    try { await unblockUser(userId); await load(); } catch (e) { Alert.alert("Couldn't unblock", communityErrorMessage(e)); }
  };

  const header = (
    <YStack alignItems="center" paddingHorizontal={20} paddingBottom={16}>
      <Avatar name={name} userId={userId} size={84} />
      <TText fontFamily="Chirp-Heavy" fontSize={21} color={c.text} marginTop={12} textAlign="center">{name}</TText>
      {since && <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginTop={2}>On Strompulse since {since}</TText>}
      <XStack alignSelf="stretch" marginTop={16} backgroundColor={c.cardBg} borderRadius={18} borderWidth={1} borderColor={c.divider} paddingVertical={12}>
        {[
          { n: stats?.posts ?? card?.post_count ?? 0, l: "Posts" },
          { n: stats?.likes ?? 0, l: "Likes" },
          { n: stats?.comments ?? 0, l: "Comments" },
          { n: stats?.reposts ?? 0, l: "Reposts" },
          { n: stats?.cities ?? 0, l: stats?.cities === 1 ? "City" : "Cities" },
        ].map((s, i) => (
          <YStack key={i} flex={1} alignItems="center" borderLeftWidth={i ? 1 : 0} borderColor={c.divider}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={c.text}>{compactCount(s.n)}</TText>
            <TText fontFamily="Chirp-Medium" fontSize={10.5} color={c.sub} numberOfLines={1}>{s.l}</TText>
          </YStack>
        ))}
      </XStack>

      {card?.is_me && (
        <XStack gap={10} marginTop={12} alignSelf="stretch">
          {([
            { label: "New post", icon: "edit-3", to: "CreatePostScreen", params: undefined },
            { label: "Saved", icon: "bookmark", to: "SavedPostsScreen", params: undefined },
            { label: "My cities", icon: "map-pin", to: "CommunitySearchScreen", params: { startOn: "mine" } },
          ] as const).map((b) => (
            <TouchableOpacity key={b.label} style={{ flex: 1 }} onPress={() => navigation.navigate(b.to, b.params)}>
              <XStack height={42} borderRadius={14} borderWidth={1} borderColor={c.divider} backgroundColor={c.cardBg} justifyContent="center" alignItems="center" gap={6}>
                <Feather name={b.icon} size={14} color={GREEN} />
                <TText fontFamily="Chirp-Bold" fontSize={12.5} color={c.text}>{b.label}</TText>
              </XStack>
            </TouchableOpacity>
          ))}
        </XStack>
      )}

      {card && !card.is_me && (
        card.blocked_by_me ? (
          <TouchableOpacity onPress={onUnblock} style={{ marginTop: 16, alignSelf: "stretch" }}>
            <XStack borderWidth={1.5} borderColor="#EF4444" borderRadius={14} paddingVertical={12} justifyContent="center" alignItems="center" gap={8}>
              <Feather name="unlock" size={15} color="#EF4444" />
              <TText fontFamily="Chirp-Bold" fontSize={14} color="#EF4444">Unblock {name.split(" ")[0]}</TText>
            </XStack>
          </TouchableOpacity>
        ) : (
          <XStack gap={10} marginTop={16} alignSelf="stretch">
            <TouchableOpacity style={{ flex: 1 }} onPress={() => actions.messageUser(userId, name)}>
              <GXStack backgroundColor={GREEN} borderRadius={14} paddingVertical={12} justifyContent="center" alignItems="center" gap={8}>
                <Feather name="message-circle" size={15} color="#FFF" />
                <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">Message</TText>
              </GXStack>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                actions.showSheet({
                  title: name,
                  options: [
                    { label: `Report ${name.split(" ")[0]}`, icon: "flag", destructive: true, onPress: () => actions.report({ userId, label: "person" }) },
                    { label: `Block ${name.split(" ")[0]}`, icon: "slash", destructive: true, onPress: () => actions.confirmBlock(userId, name, load) },
                  ],
                })
              }
            >
              <YStack width={46} height={46} borderRadius={14} borderWidth={1} borderColor={c.divider} backgroundColor={c.cardBg} justifyContent="center" alignItems="center">
                <Feather name="more-horizontal" size={18} color={c.text} />
              </YStack>
            </TouchableOpacity>
          </XStack>
        )
      )}
      <YStack alignSelf="stretch" marginTop={18}>
        <Segmented value={tab} onChange={setTab} options={[{ key: "posts" as const, label: "Posts" }, { key: "reposts" as const, label: "Reposts" }]} />
      </YStack>
    </YStack>
  );

  const rows: Row[] = card?.blocked_by_me ? []
    : tab === "posts" ? posts.map((p) => ({ key: p.id, post: p }))
    : reposts.map((r) => ({ key: r.id, repost: r }));
  const by = { id: userId, name, isMe: card?.is_me };

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 4 }} />
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={16} color={c.text} marginLeft={12}>{card?.is_me ? "My community profile" : "Profile"}</TText>
        </XStack>
        {loading ? (
          <SkeletonProfile />
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r) => r.key}
            showsVerticalScrollIndicator
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
            ListHeaderComponent={header}
            renderItem={({ item }) => (
              <YStack paddingHorizontal={16}>
                {item.repost?.news
                  ? <NewsCard item={item.repost.news} actions={actions} navigation={navigation} horizontalPadding={16} repostedBy={by} />
                  : <PostCard post={(item.post || item.repost!.post)!} actions={actions} navigation={navigation} horizontalPadding={16} repostedBy={item.repost ? by : undefined} />}
              </YStack>
            )}
            ListEmptyComponent={
              card?.blocked_by_me
                ? <EmptyState icon="slash" title="You blocked this person" body="Unblock them to see their posts and message each other again." />
                : tab === "reposts"
                ? <EmptyState icon="repeat" title="No reposts yet" body={card?.is_me ? "Tap the repost icon on any post or Strompulse News story to share it here." : `${name.split(" ")[0]} hasn't reposted anything yet.`} />
                : <EmptyState icon="file-text" title="No posts yet" body={card?.is_me ? "Your posts will show here." : `${name.split(" ")[0]} hasn't posted yet.`} />
            }
            contentContainerStyle={{ paddingBottom: 40 }}
          />
        )}
      </SafeAreaView>
      {actions.sheets}
    </YStack>
  );
};

export default UserProfileScreen;
