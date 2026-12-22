// src/screens/ChatListScreen.tsx — all my chats. Used as the "Messages" tab and as the "ChatListScreen" route.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBar, Platform, FlatList, TouchableOpacity, TextInput, RefreshControl } from "react-native";
import { ScrollFlatList } from "../components/ScrollList";
import { showTabBar, tabBarScrollFor } from "../utils/tabBarScroll";

import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../components/GreenGradient";
import { useFocusEffect } from "@react-navigation/native";
import TabSafeArea from "../components/TabSafeArea";
import { useTheme } from "../theme/ThemeContext";
import { F, useFresh, useFreshFonts } from "../theme/fresh";
import { FreshHeader, Title, useFreshMenu } from "../components/fresh";
import { MagnifyingGlass, X, PencilSimpleLine, ChatCircleDots, WifiSlash, BellSlash } from "phosphor-react-native";
import { Avatar } from "../components/community/ui";
import { ChatSummary, listChats, onChatChanged, getMyUserId, chatTimeLabel, avatarColor, DISAPPEAR_HOURS } from "../utils/chat";
import { SkeletonList } from "../components/Skeleton";
import { useOnlineUsers } from "../utils/presence";
import { BackButton } from "../components/BackButton";
import MomentsRow from "../components/chat/MomentsRow";

const onTabScroll = tabBarScrollFor("Messages");

const ChatListScreen = ({ navigation, route }: any) => {
  const { isDarkMode } = useTheme();
  const T = useFresh();
  useFreshFonts();
  const menu = useFreshMenu(navigation);
  const isTab = route?.name === "Messages";
  const theme = { textPrimary: T.ink, textSecondary: T.sub };
  const pageBg = T.page;
  const cardBg = T.card;
  const divider = T.line;

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [query, setQuery] = useState("");
  const [me, setMe] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await listChats();
    setChats(res.chats);
    setOffline(res.offline);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => {
    getMyUserId().then(setMe);
    refresh();
  }, [refresh]));

  // New message anywhere → refresh the list
  useEffect(() => onChatChanged(() => { refresh(); }), [refresh]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  // A shorter list may not scroll at all, so searching always brings the tab bar back
  useEffect(() => { if (isTab) showTabBar(); }, [query, isTab]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => (c.title || "").toLowerCase().includes(q) || (c.last_message_preview || "").toLowerCase().includes(q));
  }, [chats, query]);

  const onlineIds = useOnlineUsers();
  const renderAvatar = (c: ChatSummary) => {
    if (c.kind !== "direct") {
      return (
        <YStack width={50} height={50} borderRadius={25} backgroundColor={T.accentSoft} justifyContent="center" alignItems="center">
          <TText fontSize={22}>{c.emoji || (c.kind === "community" ? "👥" : "💬")}</TText>
        </YStack>
      );
    }
    // Green dot = they have Strompulse open right now
    return (
      <YStack>
        <Avatar name={c.title || "?"} userId={c.other_user_id} size={50} />
        {!!c.other_user_id && onlineIds.has(c.other_user_id) && (
          <YStack position="absolute" right={1} bottom={1} width={14} height={14} borderRadius={7} backgroundColor="#22C55E" borderWidth={2.5} borderColor={cardBg} />
        )}
      </YStack>
    );
  };

  const previewFor = (c: ChatSummary) => {
    if (!c.last_message_preview) return Date.now() - new Date(c.last_message_at).getTime() > DISAPPEAR_HOURS * 3600 * 1000 ? `No messages in the last ${DISAPPEAR_HOURS} hours` : c.kind === "direct" ? "Say hi 👋" : "No messages yet";
    if (c.last_sender_id && c.last_sender_id === me) return `You: ${c.last_message_preview}`;
    if (c.kind !== "direct" && c.last_sender_name) return `${c.last_sender_name.split(" ")[0]}: ${c.last_message_preview}`;
    return c.last_message_preview;
  };

  const renderItem = ({ item: c }: { item: ChatSummary }) => {
    const unread = c.unread > 0;
    return (
      <TouchableOpacity activeOpacity={0.8} onPress={() => navigation.navigate("ChatScreen", { conversationId: c.id, title: c.title, kind: c.kind, emoji: c.emoji })}>
        <XStack backgroundColor={cardBg} borderRadius={24} borderWidth={unread ? 1.5 : 0} borderColor={T.accent} padding={12} alignItems="center" marginBottom={10} {...T.shadow}>
          {renderAvatar(c)}
          <YStack flex={1} marginLeft={12}>
            <XStack alignItems="center" justifyContent="space-between">
              <XStack alignItems="center" gap={6} flex={1} paddingRight={8}>
                <TText fontFamily={F.b} fontSize={15} color={theme.textPrimary} numberOfLines={1} flexShrink={1}>{c.title}</TText>
                {c.kind === "community" && (
                  <YStack backgroundColor={isDarkMode ? "rgba(139,92,246,0.18)" : "#F3E8FF"} paddingHorizontal={5} paddingVertical={1} borderRadius={5}>
                    <TText fontFamily={F.b} fontSize={8} color="#8B5CF6">COMMUNITY</TText>
                  </YStack>
                )}
                {c.muted && <BellSlash size={12} color={theme.textSecondary} weight="bold" />}
              </XStack>
              <TText fontFamily={F.r} fontSize={11} color={unread ? "#10BE7E" : theme.textSecondary}>{chatTimeLabel(c.last_message_at)}</TText>
            </XStack>
            <XStack alignItems="center" justifyContent="space-between" marginTop={3}>
              <TText flex={1} fontFamily={unread ? F.b : F.r} fontSize={12} color={unread ? theme.textPrimary : theme.textSecondary} numberOfLines={1} paddingRight={8}>
                {previewFor(c)}
              </TText>
              {unread && (
                <YStack minWidth={20} height={20} borderRadius={10} backgroundColor={c.muted ? theme.textSecondary : "#10BE7E"} justifyContent="center" alignItems="center" paddingHorizontal={5}>
                  <TText fontFamily={F.b} fontSize={10} color="#FFF">{c.unread > 99 ? "99+" : c.unread}</TText>
                </YStack>
              )}
            </XStack>
          </YStack>
        </XStack>
      </TouchableOpacity>
    );
  };

  return (
    <YStack flex={1} backgroundColor={pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <TabSafeArea>
        {isTab ? (
          <FreshHeader onMenu={menu.open} />
        ) : (
          <XStack alignItems="center" paddingHorizontal={18} paddingTop={Platform.OS === "android" ? 16 : 6} paddingBottom={6}>
            <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 2 }} />
          </XStack>
        )}

        <YStack paddingHorizontal={18}>
          <Title
            top={6}
            size={26}
            right={
              <TouchableOpacity onPress={() => navigation.navigate("NewChatScreen")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <GXStack height={40} paddingHorizontal={14} borderRadius={20} backgroundColor={T.primary} alignItems="center" gap={6}>
                  <PencilSimpleLine size={16} color={T.onPrimary} weight="bold" />
                  <TText fontFamily={F.b} fontSize={13} color={T.onPrimary}>New chat</TText>
                </GXStack>
              </TouchableOpacity>
            }
          >
            Chats
          </Title>
          <TText fontFamily={F.r} fontSize={12.5} color={T.sub} marginTop={-8} marginBottom={12}>Messages disappear 1 hour after they're read</TText>

          <XStack marginBottom={12} backgroundColor={T.card} borderRadius={26} paddingHorizontal={16} height={52} alignItems="center" {...T.shadow}>
            <MagnifyingGlass size={18} color={T.sub} weight="bold" />
            <TextInput
              style={{ flex: 1, marginLeft: 10, fontFamily: F.r, fontSize: 14.5, color: T.ink, paddingVertical: 0 }}
              placeholder="Search messages"
              placeholderTextColor={T.sub}
              value={query}
              onChangeText={setQuery}
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery("")}>
                <YStack width={26} height={26} borderRadius={13} backgroundColor={T.soft} justifyContent="center" alignItems="center"><X size={13} color={T.ink} weight="bold" /></YStack>
              </TouchableOpacity>
            )}
          </XStack>
        </YStack>

        {offline && (
          <XStack marginHorizontal={18} marginBottom={10} backgroundColor={isDarkMode ? "rgba(245,158,11,0.12)" : "#FEF3C7"} borderRadius={18} padding={12} gap={8} alignItems="center">
            <WifiSlash size={14} color="#F59E0B" weight="bold" />
            <TText flex={1} fontFamily={F.r} fontSize={12} color={theme.textPrimary}>You're offline. Showing your last saved chats.</TText>
          </XStack>
        )}

        {loading ? (
          <YStack flex={1}><MomentsRow navigation={navigation} /><SkeletonList /></YStack>
        ) : (
          <ScrollFlatList
            data={filtered}
            onScroll={isTab ? onTabScroll : undefined}
            scrollEventThrottle={16}
            scrollIndicatorInsets={{ top: 6, bottom: isTab ? 124 : 6 }}
            keyExtractor={(c) => c.id}
            renderItem={renderItem}
            contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: isTab ? 130 : 40, flexGrow: 1 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10BE7E" />}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={query ? null : <YStack marginHorizontal={-18}><MomentsRow navigation={navigation} /></YStack>}
            ListEmptyComponent={
              <YStack flex={1} alignItems="center" justifyContent="center" paddingHorizontal={30} paddingTop={60}>
                <YStack width={76} height={76} borderRadius={38} backgroundColor={T.accentSoft} justifyContent="center" alignItems="center" marginBottom={16}>
                  <ChatCircleDots size={34} color={T.accentText} weight="duotone" />
                </YStack>
                <TText fontFamily={F.b} fontSize={17} color={theme.textPrimary} marginBottom={6}>{query ? "No matching chats" : "No chats yet"}</TText>
                <TText fontFamily={F.r} fontSize={13} color={theme.textSecondary} textAlign="center" lineHeight={19} marginBottom={20}>
                  Chat with your emergency contacts, community members and anyone on Strompulse.
                </TText>
                {!query && (
                  <TouchableOpacity onPress={() => navigation.navigate("NewChatScreen")}>
                    <GXStack backgroundColor={T.primary} borderRadius={22} paddingHorizontal={22} height={50} alignItems="center" gap={8}>
                      <PencilSimpleLine size={16} color={T.onPrimary} weight="bold" />
                      <TText fontFamily={F.b} fontSize={14} color={T.onPrimary}>Start a chat</TText>
                    </GXStack>
                  </TouchableOpacity>
                )}
              </YStack>
            }
          />
        )}
      </TabSafeArea>
      {menu.element}
    </YStack>
  );
};

export default ChatListScreen;
