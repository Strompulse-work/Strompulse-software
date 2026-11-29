// src/screens/SavedPostsScreen.tsx — saved posts + people you've blocked
import React, { useCallback, useEffect, useState } from "react";
import { StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from "react-native";
import { GradientFill } from "../components/GreenGradient";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { Post, loadFeed, getBlockedUsers, unblockUser, communityErrorMessage } from "../utils/communities";
import { useCColors, GREEN, Avatar, EmptyState } from "../components/community/ui";
import PostCard, { usePostActions, usePostSync } from "../components/community/PostCard";

const SavedPostsScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const actions = usePostActions(navigation);
  const [tab, setTab] = useState<"saved" | "blocked">(route.params?.tab === "blocked" ? "blocked" : "saved");
  const [posts, setPosts] = useState<Post[]>([]);
  const [blocked, setBlocked] = useState<{ user_id: string; display_name: string; blocked_at: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  usePostSync(setPosts);

  const load = useCallback(async () => {
    try {
      const [p, b] = await Promise.all([loadFeed({ mode: "saved", sort: "new", limit: 50 }).catch(() => []), getBlockedUsers().catch(() => [])]);
      setPosts(p as Post[]);
      setBlocked(b);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, []);

  // Unsaved posts drop out of the list
  useEffect(() => { setPosts((prev) => prev.filter((p) => p.saved_by_me)); }, [posts.map((p) => p.saved_by_me).join()]);

  const onUnblock = (u: { user_id: string; display_name: string }) =>
    Alert.alert(`Unblock ${u.display_name}?`, "You'll see each other's posts and comments again, and they can message you.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unblock",
        onPress: async () => {
          try { await unblockUser(u.user_id); setBlocked((prev) => prev.filter((x) => x.user_id !== u.user_id)); }
          catch (e) { Alert.alert("Couldn't unblock", communityErrorMessage(e)); }
        },
      },
    ]);

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider }}>
            <Feather name="chevron-left" size={20} color={c.text} />
          </TouchableOpacity>
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={16} color={c.text} marginLeft={12}>Saved & blocked</TText>
        </XStack>
        <XStack marginHorizontal={16} backgroundColor={c.cardBg} borderRadius={14} borderWidth={1} borderColor={c.divider} padding={3} marginBottom={12}>
          {(["saved", "blocked"] as const).map((t) => (
            <TouchableOpacity key={t} style={{ flex: 1 }} onPress={() => setTab(t)}>
              <YStack paddingVertical={9} borderRadius={11} alignItems="center" backgroundColor={tab === t ? GREEN : "transparent"}>{(tab === t) && <GradientFill radius={11} />}
                <TText fontFamily="Chirp-Bold" fontSize={13} color={tab === t ? "#FFF" : c.sub}>{t === "saved" ? `Saved posts` : `Blocked (${blocked.length})`}</TText>
              </YStack>
            </TouchableOpacity>
          ))}
        </XStack>

        {loading ? (
          <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
        ) : tab === "saved" ? (
          <FlatList
            data={posts}
            keyExtractor={(p) => p.id}
            renderItem={({ item }) => <YStack paddingHorizontal={16}><PostCard post={item} actions={actions} navigation={navigation} horizontalPadding={16} /></YStack>}
            ListEmptyComponent={<EmptyState icon="bookmark" title="No saved posts" body="Tap the bookmark on any post to keep it here." />}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={GREEN} colors={[GREEN]} />}
            contentContainerStyle={{ paddingBottom: 40 }}
          />
        ) : (
          <FlatList
            data={blocked}
            keyExtractor={(b) => b.user_id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
            renderItem={({ item }) => (
              <XStack alignItems="center" backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider} padding={12} marginBottom={8} gap={12}>
                <Avatar name={item.display_name} size={38} />
                <TText flex={1} fontFamily="Chirp-Bold" fontSize={14} color={c.text} numberOfLines={1}>{item.display_name}</TText>
                <TouchableOpacity onPress={() => onUnblock(item)}>
                  <XStack borderWidth={1} borderColor={c.divider} borderRadius={12} paddingHorizontal={12} paddingVertical={7}>
                    <TText fontFamily="Chirp-Bold" fontSize={12} color={c.text}>Unblock</TText>
                  </XStack>
                </TouchableOpacity>
              </XStack>
            )}
            ListEmptyComponent={<EmptyState icon="shield" title="No one blocked" body="People you block can't message you, and you won't see each other's posts or comments." />}
          />
        )}
      </SafeAreaView>
      {actions.sheets}
    </YStack>
  );
};

export default SavedPostsScreen;
