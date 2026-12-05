// src/screens/UserProfileScreen.tsx — someone's public card + their posts (tap a name or avatar)
// Params: { userId: string, name?: string }
import React, { useCallback, useEffect, useState } from "react";
import { StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import { Post, UserCard, getUserCard, loadFeed, unblockUser, communityErrorMessage } from "../utils/communities";
import { useCColors, GREEN, Avatar, EmptyState } from "../components/community/ui";
import PostCard, { usePostActions, usePostSync } from "../components/community/PostCard";

const UserProfileScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const actions = usePostActions(navigation);
  const userId: string = route.params?.userId;
  const [card, setCard] = useState<UserCard | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  usePostSync(setPosts);

  const load = useCallback(async () => {
    try {
      const [u, p] = await Promise.all([getUserCard(userId), loadFeed({ mode: "user", userId, sort: "new", limit: 30 }).catch(() => [])]);
      setCard(u);
      setPosts(p as Post[]);
    } catch {} finally {
      setLoading(false);
    }
  }, [userId]);
  useEffect(() => { load(); }, []);

  const name = card?.display_name || route.params?.name || "StromPulse user";
  const since = card?.member_since ? new Date(card.member_since).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : null;

  const onUnblock = async () => {
    try { await unblockUser(userId); await load(); } catch (e) { Alert.alert("Couldn't unblock", communityErrorMessage(e)); }
  };

  const header = (
    <YStack alignItems="center" paddingHorizontal={20} paddingBottom={16}>
      <Avatar name={name} userId={userId} size={84} />
      <TText fontFamily="Chirp-Heavy" fontSize={21} color={c.text} marginTop={12} textAlign="center">{name}</TText>
      {since && <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginTop={2}>On StromPulse since {since}</TText>}
      <XStack gap={10} marginTop={14}>
        {[
          { n: card?.post_count ?? 0, l: "Posts" },
          { n: card?.community_count ?? 0, l: "Communities" },
        ].map((s) => (
          <YStack key={s.l} alignItems="center" backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider} paddingHorizontal={22} paddingVertical={10}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={c.text}>{s.n}</TText>
            <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>{s.l}</TText>
          </YStack>
        ))}
      </XStack>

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
      <TText alignSelf="flex-start" fontFamily="Chirp-Heavy" fontSize={15} color={c.text} marginTop={22}>
        {card?.is_me ? "Your posts" : "Posts"}
      </TText>
    </YStack>
  );

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider }}>
            <Feather name="chevron-left" size={20} color={c.text} />
          </TouchableOpacity>
        </XStack>
        {loading ? (
          <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={card?.blocked_by_me ? [] : posts}
            keyExtractor={(p) => p.id}
            ListHeaderComponent={header}
            renderItem={({ item }) => (
              <YStack paddingHorizontal={16}><PostCard post={item} actions={actions} navigation={navigation} horizontalPadding={16} /></YStack>
            )}
            ListEmptyComponent={
              card?.blocked_by_me
                ? <EmptyState icon="slash" title="You blocked this person" body="Unblock them to see their posts and message each other again." />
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
