// src/screens/ChatScreen.tsx — one conversation (route: "ChatScreen")
// Params: { conversationId, title?, kind?, emoji? }
// Ticks (✓ sent · ✓✓ delivered · blue ✓✓ read), "typing…", shared posts, group admin tools,
// and messages that disappear after 48 hours.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Alert, Linking, Modal, ScrollView, Switch, Animated, Image,
} from "react-native";
import { GradientFill } from "../components/GreenGradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../theme/ThemeContext";
import {
  ChatMessage, ChatSummary, ChatMember, getMyUserId, getChatSummary, getChatMembers, loadMessages,
  sendTextMessage, sendLocationMessage, markChatRead, subscribeToConversation, setActiveConversation,
  setChatMuted, leaveChat, chatErrorMessage, chatDayLabel, avatarColor, notifyChatChanged,
  Receipt, getReceipts, subscribeToReceipts, messageStatus, joinTypingChannel, TypingPerson, isExpired,
  setChatAdmin, removeChatMember, renameGroupChat, openDirectChat, DISAPPEAR_HOURS,
} from "../utils/chat";
import { blockUser, communityErrorMessage } from "../utils/communities";

const READ_BLUE = "#1D4ED8";

// Three dots that jump one after another (shown bottom-left while someone types)
const TypingDots = ({ color }: { color: string }) => {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const anims = dots.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 150),
          Animated.timing(v, { toValue: 1, duration: 280, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 280, useNativeDriver: true }),
          Animated.delay((2 - i) * 150 + 200),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, []);
  return (
    <XStack alignItems="center" gap={4} height={14}>
      {dots.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: 7, height: 7, borderRadius: 4, backgroundColor: color,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
          }}
        />
      ))}
    </XStack>
  );
};

// ✓ / ✓✓ / blue ✓✓
const Ticks = ({ status, color }: { status: string; color: string }) => {
  if (status === "pending") return <Feather name="clock" size={10} color={color} />;
  if (status === "failed") return <Feather name="alert-circle" size={11} color="#FEE2E2" />;
  if (status === "read") return <Ionicons name="checkmark-done" size={15} color={READ_BLUE} />;
  if (status === "delivered") return <Ionicons name="checkmark-done" size={15} color={color} />;
  return <Ionicons name="checkmark" size={14} color={color} />;
};

const PAGE = 40;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

const ChatScreen = ({ navigation, route }: any) => {
  const { theme, isDarkMode } = useTheme();
  const pageBg = isDarkMode ? "#0E110F" : theme.pageBg;
  const cardBg = isDarkMode ? "#171C19" : "#FFFFFF";
  const divider = isDarkMode ? "#252C28" : theme.divider;
  const theirBubble = isDarkMode ? "#1F2622" : "#FFFFFF";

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
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [typingPeople, setTypingPeople] = useState<TypingPerson[]>([]);
  const [editingName, setEditingName] = useState<string | null>(null);
  const typingRef = useRef<ReturnType<typeof joinTypingChannel> | null>(null);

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
      if (m.kind === "system") refreshMeta(); // admin changes, renames, people added/removed
      setTypingPeople((prev) => prev.filter((p) => p.user_id !== m.sender_id));
      markReadSoon();
    });
    return off;
  }, [conversationId]);

  // Ticks: when the others received / read my messages
  useEffect(() => {
    let alive = true;
    getReceipts(conversationId).then((r) => { if (alive) setReceipts(r); });
    const off = subscribeToReceipts(conversationId, (r) => {
      setReceipts((prev) => {
        if (r.user_id === me) return prev;
        const rest = prev.filter((x) => x.user_id !== r.user_id);
        return [...rest, r];
      });
    });
    return () => { alive = false; off(); };
  }, [conversationId, me]);

  // "typing…"
  useEffect(() => {
    if (!me) return;
    let alive = true;
    (async () => {
      const name = (await AsyncStorage.getItem("global_name").catch(() => null)) || "Someone";
      if (!alive) return;
      typingRef.current = joinTypingChannel(conversationId, { user_id: me, name }, setTypingPeople);
    })();
    return () => {
      alive = false;
      typingRef.current?.leave();
      typingRef.current = null;
    };
  }, [conversationId, me]);

  // Messages disappear 48 hours after they are sent
  useEffect(() => {
    const t = setInterval(() => setMessages((prev) => (prev.some(isExpired) ? prev.filter((m) => !isExpired(m)) : prev)), 60000);
    return () => clearInterval(t);
  }, []);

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
    typingRef.current?.stopped();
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

  // ---------- group admin tools ----------
  const amAdmin = kind === "group" && !!members.find((m) => m.user_id === me)?.is_admin;

  const messageMember = async (m: ChatMember) => {
    try {
      const id = await openDirectChat(m.user_id);
      setInfoOpen(false);
      navigation.push("ChatScreen", { conversationId: id, title: m.display_name, kind: "direct" });
    } catch (e) {
      Alert.alert("Couldn't open chat", chatErrorMessage(e));
    }
  };

  const runAdmin = async (fn: () => Promise<void>) => {
    try { await fn(); await refreshMeta(); } catch (e) { Alert.alert("Couldn't update the group", chatErrorMessage(e)); }
  };

  const onMemberPress = (m: ChatMember) => {
    if (m.user_id === me) return;
    const buttons: any[] = [{ text: `Message ${m.display_name.split(" ")[0]}`, onPress: () => messageMember(m) }];
    if (amAdmin && !m.is_creator) {
      buttons.push(
        m.is_admin
          ? { text: "Dismiss as admin", onPress: () => runAdmin(() => setChatAdmin(conversationId, m.user_id, false)) }
          : { text: "Make group admin", onPress: () => runAdmin(() => setChatAdmin(conversationId, m.user_id, true)) },
        {
          text: "Remove from group", style: "destructive",
          onPress: () => Alert.alert("Remove from group?", `${m.display_name} will stop getting messages from "${title}".`, [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => runAdmin(() => removeChatMember(conversationId, m.user_id)) },
          ]),
        }
      );
    }
    buttons.push({ text: "Cancel", style: "cancel" });
    Alert.alert(m.display_name, m.is_creator ? "Group creator" : m.is_admin ? "Group admin" : "Member", buttons);
  };

  const saveGroupName = async () => {
    const t = (editingName || "").trim();
    if (!t) return;
    await runAdmin(() => renameGroupChat(conversationId, t));
    setEditingName(null);
  };

  // ---------- rendering ----------
  const typingLabel = useMemo(() => {
    if (!typingPeople.length) return null;
    if (kind === "direct") return "typing…";
    const first = typingPeople[0].name.split(" ")[0];
    return typingPeople.length === 1 ? `${first} is typing…` : `${first} and ${typingPeople.length - 1} more are typing…`;
  }, [typingPeople, kind]);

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
      <YStack alignSelf="center" backgroundColor={isDarkMode ? "#1F2622" : theme.divider} paddingHorizontal={12} paddingVertical={4} borderRadius={10} marginVertical={10}>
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
    const bubbleBg = mine ? "#10BE7E" : theirBubble;
    const textColor = mine ? "#FFFFFF" : theme.textPrimary;
    const metaColor = mine ? "rgba(255,255,255,0.8)" : theme.textSecondary;

    const meta = (
      <XStack alignItems="center" gap={4} alignSelf="flex-end" marginTop={3}>
        <TText fontFamily="Chirp-Medium" fontSize={10} color={metaColor}>{item.failed ? "Not sent" : timeOf(item.created_at)}</TText>
        {mine && <Ticks status={messageStatus(item, receipts)} color={metaColor} />}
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
            activeOpacity={item.failed || item.kind === "location" || item.kind === "post" ? 0.7 : 1}
            disabled={!item.failed && item.kind !== "location" && item.kind !== "post"}
            onPress={() =>
              item.failed ? retry(item)
              : item.kind === "post" && item.meta ? (item.meta.news_id ? navigation.navigate("NewsDetailScreen", { newsId: item.meta.news_id }) : navigation.navigate("PostDetailScreen", { postId: item.meta.post_id }))
              : openMap(item)
            }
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
              {item.kind === "post" && item.meta ? (
                <YStack minWidth={220}>
                  <YStack borderRadius={12} overflow="hidden" backgroundColor={mine ? "rgba(255,255,255,0.18)" : (isDarkMode ? "#171C19" : theme.soft)} marginBottom={2}>
                    {item.meta.image ? (
                      <YStack>
                        <Image source={{ uri: item.meta.image }} style={{ width: "100%", height: 130 }} resizeMode="cover" />
                        {item.meta.is_video && (
                          <YStack position="absolute" top={0} left={0} right={0} bottom={0} justifyContent="center" alignItems="center">
                            <YStack width={38} height={38} borderRadius={19} backgroundColor="rgba(0,0,0,0.55)" justifyContent="center" alignItems="center">
                              <Feather name="play" size={18} color="#FFF" />
                            </YStack>
                          </YStack>
                        )}
                      </YStack>
                    ) : item.meta.is_video ? (
                      <YStack height={90} backgroundColor="#0E110F" justifyContent="center" alignItems="center"><Feather name="play-circle" size={30} color="#FFF" /></YStack>
                    ) : null}
                    <YStack padding={10}>
                      <XStack alignItems="center" gap={5} marginBottom={3}>
                        <Feather name={item.meta.news_id ? "zap" : "users"} size={10} color={mine ? "#FFF" : "#10BE7E"} />
                        <TText fontFamily="Chirp-Bold" fontSize={10} color={mine ? "#FFF" : "#10BE7E"} numberOfLines={1}>{item.meta.community_name || "Community post"}</TText>
                      </XStack>
                      <TText fontFamily="Chirp-Heavy" fontSize={14} color={textColor} numberOfLines={2}>{item.meta.title}</TText>
                      {!!item.meta.excerpt && <TText fontFamily="Chirp-Medium" fontSize={12} color={metaColor} numberOfLines={2} marginTop={2}>{item.meta.excerpt}</TText>}
                      <TText fontFamily="Chirp-Bold" fontSize={11} color={mine ? "#FFF" : "#10BE7E"} marginTop={6}>View post ›</TText>
                    </YStack>
                  </YStack>
                </YStack>
              ) : item.kind === "location" ? (
                <YStack minWidth={190}>
                  <XStack alignItems="center" gap={8} marginBottom={6}>
                    <YStack width={32} height={32} borderRadius={16} backgroundColor={mine ? "rgba(255,255,255,0.22)" : (isDarkMode ? "rgba(16,190,126,0.15)" : "#ECFDF5")} justifyContent="center" alignItems="center">
                      <Feather name="map-pin" size={15} color={mine ? "#FFF" : "#10BE7E"} />
                    </YStack>
                    <YStack flex={1}>
                      <TText fontFamily="Chirp-Heavy" fontSize={13} color={textColor}>Shared location</TText>
                      <TText fontFamily="Chirp-Medium" fontSize={11} color={metaColor} numberOfLines={2}>{item.body || "Location"}</TText>
                    </YStack>
                  </XStack>
                  <XStack borderRadius={10} paddingVertical={6} justifyContent="center" alignItems="center" gap={6} backgroundColor={mine ? "rgba(255,255,255,0.2)" : (isDarkMode ? "#171C19" : theme.soft)}>
                    <Feather name="navigation" size={11} color={mine ? "#FFF" : "#10BE7E"} />
                    <TText fontFamily="Chirp-Bold" fontSize={11} color={mine ? "#FFF" : "#10BE7E"}>Open in Maps</TText>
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
    <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center">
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
              <TText fontFamily={typingLabel ? "Chirp-Bold" : "Chirp-Medium"} fontSize={11} color={typingLabel ? "#10BE7E" : theme.textSecondary} numberOfLines={1}>{typingLabel || headerSubtitle}</TText>
            </YStack>
          </TouchableOpacity>
          {summary?.muted && <Feather name="bell-off" size={16} color={theme.textSecondary} style={{ marginRight: 6 }} />}
        </XStack>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {loading ? (
            <YStack flex={1} justifyContent="center" alignItems="center"><ActivityIndicator color="#10BE7E" /></YStack>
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
              ListHeaderComponent={
                // inverted list → the header sits at the bottom, just above the composer
                typingPeople.length ? (
                  <XStack paddingHorizontal={12} marginTop={6} alignItems="flex-end" gap={6}>
                    {kind !== "direct" && (
                      <YStack width={28} height={28} borderRadius={14} backgroundColor={avatarColor(typingPeople[0].name)} justifyContent="center" alignItems="center">
                        <TText fontFamily="Chirp-Heavy" fontSize={11} color="#FFF">{typingPeople[0].name.charAt(0).toUpperCase()}</TText>
                      </YStack>
                    )}
                    <YStack backgroundColor={theirBubble} borderRadius={18} borderBottomLeftRadius={6} borderWidth={1} borderColor={divider} paddingHorizontal={14} paddingVertical={11}>
                      <TypingDots color={theme.textSecondary} />
                    </YStack>
                  </XStack>
                ) : null
              }
              ListFooterComponent={
                <YStack>
                  {loadingOlder && <ActivityIndicator color="#10BE7E" style={{ marginVertical: 10 }} />}
                  {!hasMore && messages.length > 0 && (
                    <XStack alignSelf="center" alignItems="center" gap={6} backgroundColor={isDarkMode ? "#1F2622" : "#FEF9C3"} paddingHorizontal={12} paddingVertical={6} borderRadius={10} marginTop={8} marginBottom={4} marginHorizontal={30}>
                      <Feather name="clock" size={11} color={isDarkMode ? "#FACC15" : "#854D0E"} />
                      <TText fontFamily="Chirp-Medium" fontSize={11} color={isDarkMode ? "#FACC15" : "#854D0E"} textAlign="center">Messages disappear {DISAPPEAR_HOURS} hours after they're sent.</TText>
                    </XStack>
                  )}
                </YStack>
              }
              ListEmptyComponent={
                // inverted list → flip the empty state back upright
                <YStack flex={1} justifyContent="center" alignItems="center" paddingHorizontal={30} style={{ transform: [{ scaleY: -1 }] }}>
                  <YStack width={64} height={64} borderRadius={32} backgroundColor={isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center" marginBottom={12}>
                    <Feather name="message-circle" size={26} color="#10BE7E" />
                  </YStack>
                  <TText fontFamily="Chirp-Heavy" fontSize={15} color={theme.textPrimary} marginBottom={4}>No messages yet</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} textAlign="center">Say hi 👋 or share your location.{"\n"}Messages disappear after {DISAPPEAR_HOURS} hours.</TText>
                </YStack>
              }
            />
          )}

          {/* Composer */}
          <XStack alignItems="flex-end" paddingHorizontal={10} paddingTop={8} paddingBottom={Platform.OS === "ios" ? 8 : 12} backgroundColor={cardBg} borderTopWidth={1} borderTopColor={divider} gap={8}>
            <TouchableOpacity onPress={onShareLocation} disabled={sharingLocation} style={{ paddingBottom: 4 }}>
              <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center">
                {sharingLocation ? <ActivityIndicator size="small" color="#10BE7E" /> : <Feather name="map-pin" size={18} color="#10BE7E" />}
              </YStack>
            </TouchableOpacity>
            <YStack flex={1} backgroundColor={isDarkMode ? "#1F2622" : theme.soft} borderRadius={22} paddingHorizontal={14} paddingVertical={Platform.OS === "ios" ? 10 : 4} minHeight={44} justifyContent="center">
              <TextInput
                style={{ fontFamily: "Chirp-Regular", fontSize: 15, color: theme.textPrimary, maxHeight: 110 }}
                placeholder="Message"
                placeholderTextColor={theme.textSecondary}
                value={text}
                onChangeText={(v) => {
                  setText(v);
                  if (v.trim()) typingRef.current?.typing();
                  else typingRef.current?.stopped();
                }}
                onBlur={() => typingRef.current?.stopped()}
                multiline
                maxLength={2000}
              />
            </YStack>
            <TouchableOpacity onPress={onSend} disabled={!canSend} style={{ paddingBottom: 2 }}>
              <YStack width={44} height={44} borderRadius={22} backgroundColor={canSend ? "#10BE7E" : (isDarkMode ? "#252C28" : "#CBD5E1")} justifyContent="center" alignItems="center">{(canSend) && <GradientFill radius={22} />}
                <Feather name="send" size={18} color="#FFF" />
              </YStack>
            </TouchableOpacity>
          </XStack>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Chat info */}
      <Modal visible={infoOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setInfoOpen(false)}>
        <YStack flex={1} backgroundColor={isDarkMode ? "#0E110F" : theme.pageBg}>
          <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={20} paddingTop={20} paddingBottom={10}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={theme.textPrimary}>Chat info</TText>
            <TouchableOpacity onPress={() => setInfoOpen(false)}><Feather name="x" size={22} color={theme.textPrimary} /></TouchableOpacity>
          </XStack>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
            <YStack alignItems="center" marginVertical={14}>
              <YStack transform={[{ scale: 1.6 }]} marginBottom={22} marginTop={10}>{headerAvatar}</YStack>
              {editingName !== null ? (
                <XStack alignItems="center" gap={8} marginTop={4} width="100%">
                  <TextInput
                    value={editingName}
                    onChangeText={setEditingName}
                    autoFocus
                    maxLength={60}
                    placeholder="Group name"
                    placeholderTextColor={theme.textSecondary}
                    style={{ flex: 1, fontFamily: "Chirp-Bold", fontSize: 16, color: theme.textPrimary, backgroundColor: cardBg, borderWidth: 1, borderColor: divider, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 }}
                  />
                  <TouchableOpacity onPress={saveGroupName}><Feather name="check" size={22} color="#10BE7E" /></TouchableOpacity>
                  <TouchableOpacity onPress={() => setEditingName(null)}><Feather name="x" size={22} color={theme.textSecondary} /></TouchableOpacity>
                </XStack>
              ) : (
                <XStack alignItems="center" gap={8}>
                  <TText fontFamily="Chirp-Heavy" fontSize={20} color={theme.textPrimary} textAlign="center">{title}</TText>
                  {amAdmin && (
                    <TouchableOpacity onPress={() => setEditingName(title)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Feather name="edit-2" size={15} color={theme.textSecondary} />
                    </TouchableOpacity>
                  )}
                </XStack>
              )}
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
              <Switch value={!!summary?.muted} onValueChange={toggleMute} trackColor={{ false: divider, true: "#10BE7E" }} thumbColor="#FFF" />
            </XStack>

            {kind === "direct" && summary?.other_user_id && (
              <YStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} overflow="hidden" marginBottom={16}>
                <TouchableOpacity onPress={() => { setInfoOpen(false); navigation.navigate("UserProfileScreen", { userId: summary.other_user_id, name: title }); }}>
                  <XStack alignItems="center" padding={14}>
                    <Feather name="user" size={17} color={theme.textSecondary} style={{ marginRight: 12 }} />
                    <TText flex={1} fontFamily="Chirp-Bold" fontSize={14} color={theme.textPrimary}>View profile & posts</TText>
                    <Feather name="chevron-right" size={16} color={theme.textSecondary} />
                  </XStack>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert(`Block ${title}?`, "They won't be able to message you, and you won't see each other's posts or comments.", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Block", style: "destructive",
                        onPress: async () => {
                          try {
                            await blockUser(summary.other_user_id!);
                            setInfoOpen(false);
                            Alert.alert("Blocked", `${title} is blocked. You can unblock them from their profile.`);
                          } catch (e) {
                            Alert.alert("Couldn't block", communityErrorMessage(e));
                          }
                        },
                      },
                    ])
                  }
                >
                  <XStack alignItems="center" padding={14} borderTopWidth={1} borderColor={divider}>
                    <Feather name="slash" size={17} color="#EF4444" style={{ marginRight: 12 }} />
                    <TText flex={1} fontFamily="Chirp-Bold" fontSize={14} color="#EF4444">Block {title}</TText>
                  </XStack>
                </TouchableOpacity>
              </YStack>
            )}

            {kind !== "direct" && (
              <>
                {amAdmin && (
                  <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} marginBottom={8} marginLeft={4}>
                    You're an admin. Tap someone to make them admin or remove them.
                  </TText>
                )}
                <XStack justifyContent="space-between" alignItems="center" marginBottom={8} marginLeft={4}>
                  <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5}>MEMBERS ({members.length})</TText>
                  {amAdmin && (
                    <TouchableOpacity onPress={() => { setInfoOpen(false); navigation.navigate("NewChatScreen", { addToConversationId: conversationId, existingMemberIds: members.map((m) => m.user_id) }); }}>
                      <TText fontFamily="Chirp-Bold" fontSize={12} color="#10BE7E">+ Add people</TText>
                    </TouchableOpacity>
                  )}
                </XStack>
                <YStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} overflow="hidden" marginBottom={16}>
                  {members.map((m, i) => (
                    <TouchableOpacity key={m.user_id} activeOpacity={0.7} disabled={m.user_id === me} onPress={() => onMemberPress(m)}>
                    <XStack alignItems="center" padding={12} borderTopWidth={i === 0 ? 0 : 1} borderColor={divider}>
                      <YStack width={34} height={34} borderRadius={17} backgroundColor={avatarColor(m.display_name)} justifyContent="center" alignItems="center" marginRight={10}>
                        <TText fontFamily="Chirp-Heavy" fontSize={13} color="#FFF">{m.display_name.charAt(0).toUpperCase()}</TText>
                      </YStack>
                      <TText flex={1} fontFamily="Chirp-Bold" fontSize={13} color={theme.textPrimary}>{m.user_id === me ? `${m.display_name} (You)` : m.display_name}</TText>
                      {m.is_admin && (
                        <YStack backgroundColor={isDarkMode ? "rgba(16,190,126,0.15)" : "#ECFDF5"} paddingHorizontal={8} paddingVertical={3} borderRadius={8}>
                          <TText fontFamily="Chirp-Bold" fontSize={10} color="#10BE7E">{kind === "community" || m.is_creator ? "Creator" : "Admin"}</TText>
                        </YStack>
                      )}
                      {m.user_id !== me && <Feather name="more-vertical" size={15} color={theme.textSecondary} style={{ marginLeft: 6 }} />}
                    </XStack>
                    </TouchableOpacity>
                  ))}
                </YStack>
              </>
            )}

            {kind === "community" ? (
              <TouchableOpacity onPress={() => { setInfoOpen(false); navigation.navigate("CommunitiesScreen"); }}>
                <XStack borderRadius={16} borderWidth={1} borderColor="#10BE7E" paddingVertical={14} justifyContent="center" alignItems="center" gap={8}>
                  <Feather name="users" size={14} color="#10BE7E" />
                  <TText fontFamily="Chirp-Bold" fontSize={14} color="#10BE7E">Manage community</TText>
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
