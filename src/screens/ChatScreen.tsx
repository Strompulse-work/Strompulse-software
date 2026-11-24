// src/screens/ChatScreen.tsx — one conversation (route: "ChatScreen")
// Params: { conversationId, title?, kind?, emoji? }
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Alert, Linking, Modal, ScrollView, Switch,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../theme/ThemeContext";
import {
  ChatMessage, ChatSummary, ChatMember, getMyUserId, getChatSummary, getChatMembers, loadMessages,
  sendTextMessage, sendLocationMessage, markChatRead, subscribeToConversation, setActiveConversation,
  setChatMuted, leaveChat, chatErrorMessage, chatDayLabel, avatarColor, notifyChatChanged,
} from "../utils/chat";

const PAGE = 40;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

const ChatScreen = ({ navigation, route }: any) => {
  const { theme, isDarkMode } = useTheme();
  const pageBg = isDarkMode ? "#0B0F0D" : theme.pageBg;
  const cardBg = isDarkMode ? "#121A16" : "#FFFFFF";
  const divider = isDarkMode ? "#2D3B34" : theme.divider;
  const theirBubble = isDarkMode ? "#1A221E" : "#FFFFFF";

  const conversationId: string = route.params?.conversationId;
  const [summary, setSummary] = useState<ChatSummary | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]); // newest first
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [text, setText] = useState("");
  const [sharingLocation, setSharingLocation] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const membersRef = useRef<ChatMember[]>([]);
  membersRef.current = members;
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const title = summary?.title || route.params?.title || "Chat";
  const kind = summary?.kind || route.params?.kind || "direct";
  const emoji = summary?.emoji ?? route.params?.emoji ?? null;
  const nameOf = useCallback((userId: string) => membersRef.current.find((m) => m.user_id === userId)?.display_name || "Someone", []);

  const refreshMeta = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([getChatSummary(conversationId), getChatMembers(conversationId)]);
      if (s) setSummary(s);
      setMembers(m);
    } catch {}
  }, [conversationId]);

  const markReadSoon = useCallback(() => {
    if (readTimer.current) clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => markChatRead(conversationId), 600);
  }, [conversationId]);

  // Initial load
  useEffect(() => {
    let alive = true;
    (async () => {
      setMe(await getMyUserId());
      refreshMeta();
      try {
        const first = await loadMessages(conversationId, undefined, PAGE);
        if (!alive) return;
        setMessages(first);
        setHasMore(first.length === PAGE);
        setLoadError(false);
      } catch {
        if (alive) setLoadError(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [conversationId]);

  // Live messages
  useEffect(() => {
    const off = subscribeToConversation(conversationId, (m) => {
      setMessages((prev) => {
        if (prev.some((x) => x.id === m.id)) return prev;
        // My own message coming back: replace the matching "sending…" bubble
        const pendingIdx = prev.findIndex((x) => x.pending && x.sender_id === m.sender_id && x.kind === m.kind && (x.body || "") === (m.body || ""));
        if (pendingIdx >= 0) {
          const next = [...prev];
          next[pendingIdx] = m;
          return next;
        }
        return [m, ...prev];
      });
      if (!membersRef.current.some((x) => x.user_id === m.sender_id)) refreshMeta(); // someone new joined
      markReadSoon();
    });
    return off;
  }, [conversationId]);

  // While this chat is on screen: no banners/pushes for it, and it counts as read
  useFocusEffect(useCallback(() => {
    setActiveConversation(conversationId);
    markChatRead(conversationId);
    return () => {
      setActiveConversation(null);
      markChatRead(conversationId);
    };
  }, [conversationId]));

  useEffect(() => () => { if (readTimer.current) clearTimeout(readTimer.current); }, []);

  const loadOlder = async () => {
    if (loadingOlder || !hasMore || messages.length === 0) return;
    const oldest = [...messages].reverse().find((m) => !m.pending);
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const older = await loadMessages(conversationId, oldest.created_at, PAGE);
      setMessages((prev) => [...prev, ...older.filter((o) => !prev.some((p) => p.id === o.id))]);
      setHasMore(older.length === PAGE);
    } catch {} finally {
      setLoadingOlder(false);
    }
  };

  // ---------- sending ----------
  const sendWithOptimism = async (temp: ChatMessage, send: () => Promise<ChatMessage>) => {
    setMessages((prev) => [temp, ...prev]);
    try {
      const saved = await send();
      setMessages((prev) => {
        const already = prev.some((x) => x.id === saved.id);
        return already ? prev.filter((x) => x.id !== temp.id) : prev.map((x) => (x.id === temp.id ? saved : x));
      });
      notifyChatChanged();
    } catch {
      setMessages((prev) => prev.map((x) => (x.id === temp.id ? { ...x, pending: false, failed: true } : x)));
    }
  };

  const onSend = () => {
    const body = text.trim();
    if (!body || !me) return;
    setText("");
    const temp: ChatMessage = {
      id: `tmp-${Date.now()}`, conversation_id: conversationId, sender_id: me, kind: "text",
      body, lat: null, lng: null, created_at: new Date().toISOString(), pending: true,
    };
    sendWithOptimism(temp, () => sendTextMessage(conversationId, body));
  };

  const retry = (m: ChatMessage) => {
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    const temp = { ...m, id: `tmp-${Date.now()}`, pending: true, failed: false, created_at: new Date().toISOString() };
    sendWithOptimism(temp, () =>
      m.kind === "location" && m.lat != null && m.lng != null
        ? sendLocationMessage(conversationId, m.lat, m.lng, m.body || undefined)
        : sendTextMessage(conversationId, m.body || "")
    );
  };

  const onShareLocation = async () => {
    if (!me || sharingLocation) return;
    setSharingLocation(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Location needed", "Allow location access to share where you are.");
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      let place = "My location";
      try {
        const r = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
        if (r[0]) place = [r[0].name || r[0].street, r[0].district || r[0].city].filter(Boolean).join(", ") || place;
      } catch {}
      Alert.alert("Share your location?", `Send your current location (${place}) to ${kind === "direct" ? title : "everyone in this chat"}?`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Share",
          onPress: () => {
            const temp: ChatMessage = {
              id: `tmp-${Date.now()}`, conversation_id: conversationId, sender_id: me, kind: "location",
              body: place, lat: loc.coords.latitude, lng: loc.coords.longitude, created_at: new Date().toISOString(), pending: true,
            };
            sendWithOptimism(temp, () => sendLocationMessage(conversationId, loc.coords.latitude, loc.coords.longitude, place));
          },
        },
      ]);
    } catch {
      Alert.alert("Couldn't get location", "Make sure location services are on and try again.");
    } finally {
      setSharingLocation(false);
    }
  };

  const openMap = (m: ChatMessage) => {
    if (m.lat == null || m.lng == null) return;
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lng}`).catch(() => {});
  };

  // ---------- info sheet actions ----------
  const toggleMute = async (v: boolean) => {
    setSummary((s) => (s ? { ...s, muted: v } : s));
    try { await setChatMuted(conversationId, v); } catch (e) { Alert.alert("Couldn't update", chatErrorMessage(e)); }
  };

  const onLeave = () => {
    const isDirect = kind === "direct";
    Alert.alert(
      isDirect ? "Remove this chat?" : "Leave group?",
      isDirect ? "It disappears from your chats. If they message you again, it comes back." : `You'll stop getting messages from "${title}".`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: isDirect ? "Remove" : "Leave", style: "destructive",
          onPress: async () => {
            try {
              await leaveChat(conversationId);
              setInfoOpen(false);
              navigation.goBack();
            } catch (e) {
              Alert.alert("Couldn't leave", chatErrorMessage(e));
            }
          },
        },
      ]
    );
  };

  // ---------- rendering ----------
  const headerSubtitle = useMemo(() => {
    if (kind === "direct") return "Tap for info";
    if (members.length) return `${members.length} members · tap for info`;
    return "Tap for info";
  }, [kind, members.length]);

  const renderItem = ({ item, index }: { item: ChatMessage; index: number }) => {
    const older = messages[index + 1]; // the message just above this one on screen
    const showDay = !older || !sameDay(older.created_at, item.created_at);
    const mine = item.sender_id === me;

    const dayChip = showDay ? (
      <YStack alignSelf="center" backgroundColor={isDarkMode ? "#1A221E" : theme.divider} paddingHorizontal={12} paddingVertical={4} borderRadius={10} marginVertical={10}>
        <TText fontFamily="Chirp-Bold" fontSize={10} color={theme.textSecondary}>{chatDayLabel(item.created_at)}</TText>
      </YStack>
    ) : null;

    if (item.kind === "system") {
      return (
        <YStack>
          {dayChip}
          <TText alignSelf="center" fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} marginVertical={6} textAlign="center" paddingHorizontal={30}>{item.body}</TText>
        </YStack>
      );
    }

    const showName = kind !== "direct" && !mine && (showDay || !older || older.sender_id !== item.sender_id || older.kind === "system");
    const senderName = nameOf(item.sender_id);
    const bubbleBg = mine ? "#00C48A" : theirBubble;
    const textColor = mine ? "#FFFFFF" : theme.textPrimary;
    const metaColor = mine ? "rgba(255,255,255,0.8)" : theme.textSecondary;

    const meta = (
      <XStack alignItems="center" gap={4} alignSelf="flex-end" marginTop={3}>
        <TText fontFamily="Chirp-Medium" fontSize={10} color={metaColor}>{item.failed ? "Not sent" : timeOf(item.created_at)}</TText>
        {mine && (item.pending ? <Feather name="clock" size={10} color={metaColor} /> : item.failed ? <Feather name="alert-circle" size={11} color="#FEE2E2" /> : <Feather name="check" size={11} color={metaColor} />)}
      </XStack>
    );

    return (
      <YStack>
        {dayChip}
        <XStack justifyContent={mine ? "flex-end" : "flex-start"} marginTop={showName ? 8 : 3} paddingHorizontal={12}>
          {!mine && kind !== "direct" && (
            <YStack width={28} marginRight={6} justifyContent="flex-end">
              {showName && (
                <YStack width={28} height={28} borderRadius={14} backgroundColor={avatarColor(senderName)} justifyContent="center" alignItems="center">
                  <TText fontFamily="Chirp-Heavy" fontSize={11} color="#FFF">{senderName.charAt(0).toUpperCase()}</TText>
                </YStack>
              )}
            </YStack>
          )}
          <TouchableOpacity
            activeOpacity={item.failed || item.kind === "location" ? 0.7 : 1}
            disabled={!item.failed && item.kind !== "location"}
            onPress={() => (item.failed ? retry(item) : openMap(item))}
            style={{ maxWidth: "78%" }}
          >
            <YStack
              backgroundColor={item.failed ? "#EF4444" : bubbleBg}
              borderRadius={18}
              borderBottomRightRadius={mine ? 6 : 18}
              borderBottomLeftRadius={mine ? 18 : 6}
              paddingHorizontal={12}
              paddingVertical={8}
              borderWidth={mine ? 0 : 1}
              borderColor={divider}
              opacity={item.pending ? 0.75 : 1}
            >
              {showName && <TText fontFamily="Chirp-Bold" fontSize={11} color={avatarColor(senderName)} marginBottom={2}>{senderName}</TText>}
              {item.kind === "location" ? (
                <YStack minWidth={190}>
                  <XStack alignItems="center" gap={8} marginBottom={6}>
                    <YStack width={32} height={32} borderRadius={16} backgroundColor={mine ? "rgba(255,255,255,0.22)" : (isDarkMode ? "rgba(0,196,138,0.15)" : "#ECFDF5")} justifyContent="center" alignItems="center">
                      <Feather name="map-pin" size={15} color={mine ? "#FFF" : "#00C48A"} />
                    </YStack>
                    <YStack flex={1}>
                      <TText fontFamily="Chirp-Heavy" fontSize={13} color={textColor}>Shared location</TText>
                      <TText fontFamily="Chirp-Medium" fontSize={11} color={metaColor} numberOfLines={2}>{item.body || "Location"}</TText>
                    </YStack>
                  </XStack>
                  <XStack borderRadius={10} paddingVertical={6} justifyContent="center" alignItems="center" gap={6} backgroundColor={mine ? "rgba(255,255,255,0.2)" : (isDarkMode ? "#121A16" : theme.soft)}>
                    <Feather name="navigation" size={11} color={mine ? "#FFF" : "#00C48A"} />
                    <TText fontFamily="Chirp-Bold" fontSize={11} color={mine ? "#FFF" : "#00C48A"}>Open in Maps</TText>
                  </XStack>
                </YStack>
              ) : (
                <TText fontFamily="Chirp-Regular" fontSize={14.5} color={textColor} lineHeight={20}>{item.body}</TText>
              )}
              {meta}
            </YStack>
            {item.failed && (
              <TText fontFamily="Chirp-Medium" fontSize={10} color="#EF4444" alignSelf="flex-end" marginTop={2}>Tap to retry</TText>
            )}
          </TouchableOpacity>
        </XStack>
      </YStack>
    );
  };

  const headerAvatar = kind === "direct" ? (
    <YStack width={40} height={40} borderRadius={20} backgroundColor={avatarColor(title)} justifyContent="center" alignItems="center">
      <TText fontFamily="Chirp-Heavy" fontSize={16} color="#FFF">{title.charAt(0).toUpperCase()}</TText>
    </YStack>
  ) : (
    <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(0,196,138,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center">
      <TText fontSize={19}>{emoji || (kind === "community" ? "👥" : "💬")}</TText>
    </YStack>
  );

  const canSend = text.trim().length > 0;

  return (
    <YStack flex={1} backgroundColor={pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        {/* Header */}
        <XStack alignItems="center" paddingHorizontal={14} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10} backgroundColor={cardBg} borderBottomWidth={1} borderBottomColor={divider}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 6, marginRight: 4 }}>
            <Feather name="chevron-left" size={24} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity style={{ flex: 1, flexDirection: "row", alignItems: "center" }} activeOpacity={0.8} onPress={() => { refreshMeta(); setInfoOpen(true); }}>
            {headerAvatar}
            <YStack marginLeft={10} flex={1}>
              <TText fontFamily="Chirp-Heavy" fontSize={16} color={theme.textPrimary} numberOfLines={1}>{title}</TText>
              <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} numberOfLines={1}>{headerSubtitle}</TText>
            </YStack>
          </TouchableOpacity>
          {summary?.muted && <Feather name="bell-off" size={16} color={theme.textSecondary} style={{ marginRight: 6 }} />}
        </XStack>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {loading ? (
            <YStack flex={1} justifyContent="center" alignItems="center"><ActivityIndicator color="#00C48A" /></YStack>
          ) : loadError && messages.length === 0 ? (
            <YStack flex={1} justifyContent="center" alignItems="center" paddingHorizontal={30}>
              <Feather name="wifi-off" size={28} color={theme.textSecondary} />
              <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} textAlign="center" marginTop={10}>Couldn't load messages. Check your connection and go back in.</TText>
            </YStack>
          ) : (
            <FlatList
              data={messages}
              inverted
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              onEndReached={loadOlder}
              onEndReachedThreshold={0.3}
              contentContainerStyle={{ paddingVertical: 10, flexGrow: 1 }}
              keyboardShouldPersistTaps="handled"
              ListFooterComponent={loadingOlder ? <ActivityIndicator color="#00C48A" style={{ marginVertical: 10 }} /> : null}
              ListEmptyComponent={
                // inverted list → flip the empty state back upright
                <YStack flex={1} justifyContent="center" alignItems="center" paddingHorizontal={30} style={{ transform: [{ scaleY: -1 }] }}>
                  <YStack width={64} height={64} borderRadius={32} backgroundColor={isDarkMode ? "rgba(0,196,138,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center" marginBottom={12}>
                    <Feather name="message-circle" size={26} color="#00C48A" />
                  </YStack>
                  <TText fontFamily="Chirp-Heavy" fontSize={15} color={theme.textPrimary} marginBottom={4}>No messages yet</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} textAlign="center">Say hi 👋 or share your location.</TText>
                </YStack>
              }
            />
          )}

          {/* Composer */}
          <XStack alignItems="flex-end" paddingHorizontal={10} paddingTop={8} paddingBottom={Platform.OS === "ios" ? 8 : 12} backgroundColor={cardBg} borderTopWidth={1} borderTopColor={divider} gap={8}>
            <TouchableOpacity onPress={onShareLocation} disabled={sharingLocation} style={{ paddingBottom: 4 }}>
              <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(0,196,138,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center">
                {sharingLocation ? <ActivityIndicator size="small" color="#00C48A" /> : <Feather name="map-pin" size={18} color="#00C48A" />}
              </YStack>
            </TouchableOpacity>
            <YStack flex={1} backgroundColor={isDarkMode ? "#1A221E" : theme.soft} borderRadius={22} paddingHorizontal={14} paddingVertical={Platform.OS === "ios" ? 10 : 4} minHeight={44} justifyContent="center">
              <TextInput
                style={{ fontFamily: "Chirp-Regular", fontSize: 15, color: theme.textPrimary, maxHeight: 110 }}
                placeholder="Message"
                placeholderTextColor={theme.textSecondary}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={2000}
              />
            </YStack>
            <TouchableOpacity onPress={onSend} disabled={!canSend} style={{ paddingBottom: 2 }}>
              <YStack width={44} height={44} borderRadius={22} backgroundColor={canSend ? "#00C48A" : (isDarkMode ? "#2D3B34" : "#CBD5E1")} justifyContent="center" alignItems="center">
                <Feather name="send" size={18} color="#FFF" />
              </YStack>
            </TouchableOpacity>
          </XStack>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Chat info */}
      <Modal visible={infoOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setInfoOpen(false)}>
        <YStack flex={1} backgroundColor={isDarkMode ? "#0B0F0D" : theme.pageBg}>
          <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={20} paddingTop={20} paddingBottom={10}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={theme.textPrimary}>Chat info</TText>
            <TouchableOpacity onPress={() => setInfoOpen(false)}><Feather name="x" size={22} color={theme.textPrimary} /></TouchableOpacity>
          </XStack>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
            <YStack alignItems="center" marginVertical={14}>
              <YStack transform={[{ scale: 1.6 }]} marginBottom={22} marginTop={10}>{headerAvatar}</YStack>
              <TText fontFamily="Chirp-Heavy" fontSize={20} color={theme.textPrimary} textAlign="center">{title}</TText>
              <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} marginTop={2}>
                {kind === "direct" ? "Direct chat" : kind === "community" ? "Community chat · follows the community's members" : "Group chat"}
              </TText>
            </YStack>

            <XStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} padding={14} alignItems="center" marginBottom={16}>
              <Feather name="bell-off" size={17} color={theme.textSecondary} style={{ marginRight: 12 }} />
              <YStack flex={1}>
                <TText fontFamily="Chirp-Bold" fontSize={14} color={theme.textPrimary}>Mute notifications</TText>
                <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary}>No pushes or banners for this chat</TText>
              </YStack>
              <Switch value={!!summary?.muted} onValueChange={toggleMute} trackColor={{ false: divider, true: "#00C48A" }} thumbColor="#FFF" />
            </XStack>

            {kind !== "direct" && (
              <>
                <XStack justifyContent="space-between" alignItems="center" marginBottom={8} marginLeft={4}>
                  <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5}>MEMBERS ({members.length})</TText>
                  {kind === "group" && summary?.is_admin && (
                    <TouchableOpacity onPress={() => { setInfoOpen(false); navigation.navigate("NewChatScreen", { addToConversationId: conversationId, existingMemberIds: members.map((m) => m.user_id) }); }}>
                      <TText fontFamily="Chirp-Bold" fontSize={12} color="#00C48A">+ Add people</TText>
                    </TouchableOpacity>
                  )}
                </XStack>
                <YStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} overflow="hidden" marginBottom={16}>
                  {members.map((m, i) => (
                    <XStack key={m.user_id} alignItems="center" padding={12} borderTopWidth={i === 0 ? 0 : 1} borderColor={divider}>
                      <YStack width={34} height={34} borderRadius={17} backgroundColor={avatarColor(m.display_name)} justifyContent="center" alignItems="center" marginRight={10}>
                        <TText fontFamily="Chirp-Heavy" fontSize={13} color="#FFF">{m.display_name.charAt(0).toUpperCase()}</TText>
                      </YStack>
                      <TText flex={1} fontFamily="Chirp-Bold" fontSize={13} color={theme.textPrimary}>{m.user_id === me ? `${m.display_name} (You)` : m.display_name}</TText>
                      {m.is_admin && (
                        <YStack backgroundColor={isDarkMode ? "rgba(0,196,138,0.15)" : "#ECFDF5"} paddingHorizontal={8} paddingVertical={3} borderRadius={8}>
                          <TText fontFamily="Chirp-Bold" fontSize={10} color="#00C48A">{kind === "community" ? "Creator" : "Admin"}</TText>
                        </YStack>
                      )}
                    </XStack>
                  ))}
                </YStack>
              </>
            )}

            {kind === "community" ? (
              <TouchableOpacity onPress={() => { setInfoOpen(false); navigation.navigate("CommunitiesScreen"); }}>
                <XStack borderRadius={16} borderWidth={1} borderColor="#00C48A" paddingVertical={14} justifyContent="center" alignItems="center" gap={8}>
                  <Feather name="users" size={14} color="#00C48A" />
                  <TText fontFamily="Chirp-Bold" fontSize={14} color="#00C48A">Manage community</TText>
                </XStack>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={onLeave}>
                <XStack borderRadius={16} borderWidth={1} borderColor="#EF4444" paddingVertical={14} justifyContent="center" alignItems="center" gap={8}>
                  <Feather name={kind === "direct" ? "trash-2" : "log-out"} size={14} color="#EF4444" />
                  <TText fontFamily="Chirp-Bold" fontSize={14} color="#EF4444">{kind === "direct" ? "Remove chat" : "Leave group"}</TText>
                </XStack>
              </TouchableOpacity>
            )}
          </ScrollView>
        </YStack>
      </Modal>
    </YStack>
  );
};

export default ChatScreen;