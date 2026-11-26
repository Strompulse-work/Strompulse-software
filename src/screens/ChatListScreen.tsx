// src/screens/ChatListScreen.tsx — all my chats (route: "ChatListScreen")
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, TextInput, RefreshControl, ActivityIndicator } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../theme/ThemeContext";
import { ChatSummary, listChats, onChatChanged, getMyUserId, chatTimeLabel, avatarColor } from "../utils/chat";

const ChatListScreen = ({ navigation }: any) => {
  const { theme, isDarkMode } = useTheme();
  const pageBg = isDarkMode ? "#0B0F0D" : theme.pageBg;
  const cardBg = isDarkMode ? "#121A16" : "#FFFFFF";
  const divider = isDarkMode ? "#2D3B34" : theme.divider;
  const inputBg = isDarkMode ? "#1A221E" : "#FFFFFF";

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => (c.title || "").toLowerCase().includes(q) || (c.last_message_preview || "").toLowerCase().includes(q));
  }, [chats, query]);

  const renderAvatar = (c: ChatSummary) => {
    if (c.kind !== "direct") {
      return (
        <YStack width={50} height={50} borderRadius={25} backgroundColor={isDarkMode ? "rgba(0,196,138,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center">
          <TText fontSize={22}>{c.emoji || (c.kind === "community" ? "👥" : "💬")}</TText>
        </YStack>
      );
    }
    return (
      <YStack width={50} height={50} borderRadius={25} backgroundColor={avatarColor(c.title)} justifyContent="center" alignItems="center">
        <TText fontFamily="Chirp-Heavy" fontSize={19} color="#FFF">{(c.title || "?").charAt(0).toUpperCase()}</TText>
      </YStack>
    );
  };

  const previewFor = (c: ChatSummary) => {
    if (!c.last_message_preview) return Date.now() - new Date(c.last_message_at).getTime() > 24 * 3600 * 1000 ? "No messages in the last 24 hours" : c.kind === "direct" ? "Say hi 👋" : "No messages yet";
    if (c.last_sender_id && c.last_sender_id === me) return `You: ${c.last_message_preview}`;
    if (c.kind !== "direct" && c.last_sender_name) return `${c.last_sender_name.split(" ")[0]}: ${c.last_message_preview}`;
    return c.last_message_preview;
  };

  const renderItem = ({ item: c }: { item: ChatSummary }) => {
    const unread = c.unread > 0;
    return (
      <TouchableOpacity activeOpacity={0.8} onPress={() => navigation.navigate("ChatScreen", { conversationId: c.id, title: c.title, kind: c.kind, emoji: c.emoji })}>
        <XStack backgroundColor={cardBg} borderRadius={20} borderWidth={1} borderColor={unread ? "#00C48A" : divider} padding={12} alignItems="center" marginBottom={10}>
          {renderAvatar(c)}
          <YStack flex={1} marginLeft={12}>
            <XStack alignItems="center" justifyContent="space-between">
              <XStack alignItems="center" gap={6} flex={1} paddingRight={8}>
                <TText fontFamily="Chirp-Heavy" fontSize={15} color={theme.textPrimary} numberOfLines={1} flexShrink={1}>{c.title}</TText>
                {c.kind === "community" && (
                  <YStack backgroundColor={isDarkMode ? "rgba(139,92,246,0.18)" : "#F3E8FF"} paddingHorizontal={5} paddingVertical={1} borderRadius={5}>
                    <TText fontFamily="Chirp-Bold" fontSize={8} color="#8B5CF6">COMMUNITY</TText>
                  </YStack>
                )}
                {c.muted && <Feather name="bell-off" size={12} color={theme.textSecondary} />}
              </XStack>
              <TText fontFamily="Chirp-Medium" fontSize={11} color={unread ? "#00C48A" : theme.textSecondary}>{chatTimeLabel(c.last_message_at)}</TText>
            </XStack>
            <XStack alignItems="center" justifyContent="space-between" marginTop={3}>
              <TText flex={1} fontFamily={unread ? "Chirp-Bold" : "Chirp-Medium"} fontSize={12} color={unread ? theme.textPrimary : theme.textSecondary} numberOfLines={1} paddingRight={8}>
                {previewFor(c)}
              </TText>
              {unread && (
                <YStack minWidth={20} height={20} borderRadius={10} backgroundColor={c.muted ? theme.textSecondary : "#00C48A"} justifyContent="center" alignItems="center" paddingHorizontal={5}>
                  <TText fontFamily="Chirp-Heavy" fontSize={10} color="#FFF">{c.unread > 99 ? "99+" : c.unread}</TText>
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
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={20} paddingTop={Platform.OS === "android" ? 20 : 10} paddingBottom={14}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: cardBg, borderRadius: 12, borderWidth: 1, borderColor: divider }}>
            <Feather name="chevron-left" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <YStack marginLeft={14} flex={1}>
            <TText fontFamily="Chirp-Heavy" fontSize={20} color={theme.textPrimary}>Chats</TText>
            <TText fontFamily="Chirp-Medium" fontSize={10} color={theme.textSecondary} letterSpacing={1} marginTop={1}>MESSAGES DISAPPEAR AFTER 24 HOURS</TText>
          </YStack>
          <TouchableOpacity onPress={() => navigation.navigate("NewChatScreen")}>
            <YStack width={42} height={42} borderRadius={21} backgroundColor="#00C48A" justifyContent="center" alignItems="center">
              <Feather name="edit" size={17} color="#FFF" />
            </YStack>
          </TouchableOpacity>
        </XStack>

        <XStack marginHorizontal={20} marginBottom={12} backgroundColor={inputBg} borderRadius={16} borderWidth={1} borderColor={divider} paddingHorizontal={14} height={46} alignItems="center">
          <Feather name="search" size={16} color={theme.textSecondary} />
          <TextInput
            style={{ flex: 1, marginLeft: 10, fontFamily: "Chirp-Medium", fontSize: 14, color: theme.textPrimary }}
            placeholder="Search chats"
            placeholderTextColor={theme.textSecondary}
            value={query}
            onChangeText={setQuery}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery("")}><Feather name="x" size={16} color={theme.textSecondary} /></TouchableOpacity>
          )}
        </XStack>

        {offline && (
          <XStack marginHorizontal={20} marginBottom={10} backgroundColor={isDarkMode ? "rgba(245,158,11,0.12)" : "#FEF3C7"} borderRadius={14} padding={10} gap={8} alignItems="center">
            <Feather name="wifi-off" size={13} color="#F59E0B" />
            <TText flex={1} fontFamily="Chirp-Medium" fontSize={12} color={theme.textPrimary}>You're offline. Showing your last saved chats.</TText>
          </XStack>
        )}

        {loading ? (
          <YStack flex={1} justifyContent="center" alignItems="center"><ActivityIndicator color="#00C48A" /></YStack>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(c) => c.id}
            renderItem={renderItem}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00C48A" />}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <YStack flex={1} alignItems="center" justifyContent="center" paddingHorizontal={30} paddingTop={60}>
                <YStack width={76} height={76} borderRadius={38} backgroundColor={isDarkMode ? "rgba(0,196,138,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center" marginBottom={16}>
                  <Feather name="message-circle" size={32} color="#00C48A" />
                </YStack>
                <TText fontFamily="Chirp-Heavy" fontSize={17} color={theme.textPrimary} marginBottom={6}>{query ? "No matching chats" : "No chats yet"}</TText>
                <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} textAlign="center" lineHeight={19} marginBottom={20}>
                  Chat with your emergency contacts, community members and anyone on StromPulse.
                </TText>
                {!query && (
                  <TouchableOpacity onPress={() => navigation.navigate("NewChatScreen")}>
                    <XStack backgroundColor="#00C48A" borderRadius={18} paddingHorizontal={22} paddingVertical={13} alignItems="center" gap={8}>
                      <Feather name="edit" size={15} color="#FFF" />
                      <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">Start a chat</TText>
                    </XStack>
                  </TouchableOpacity>
                )}
              </YStack>
            }
          />
        )}
      </SafeAreaView>
    </YStack>
  );
};

export default ChatListScreen;
