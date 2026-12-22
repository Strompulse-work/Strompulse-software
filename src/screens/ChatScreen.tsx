// src/screens/ChatScreen.tsx — one conversation (route: "ChatScreen")
// Params: { conversationId, title?, kind?, emoji? }
// Ticks (✓ sent · ✓✓ delivered · blue ✓✓ read), "typing…", shared posts, group admin tools,
// swipe a message right to reply, press and hold to react with an emoji, photos & videos, voice notes, profile photos,
// and messages that disappear after 48 hours.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Alert, Linking, Modal, ScrollView, Switch, Animated, Image, Keyboard, Dimensions,
} from "react-native";
import { ScrollBox } from "../components/ScrollList";
import { GradientFill } from "../components/GreenGradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import SwipeToReply from "../components/chat/SwipeToReply";
import { ExpoAudio, useVoiceRecorder } from "../utils/audio";
import { VoiceBubble, MediaBubble, ReplyQuote } from "../components/chat/ChatBits";
import { ReactionBar, ReactionBadge, ReactionList } from "../components/chat/Reactions";
import * as Clipboard from "expo-clipboard";
import MediaViewer from "../components/community/MediaViewer";
import { Avatar } from "../components/community/ui";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../theme/ThemeContext";
import {
  ChatMessage, ChatSummary, ChatMember, getMyUserId, getChatSummary, getChatMembers, loadMessages,
  sendTextMessage, sendLocationMessage, markChatRead, subscribeToConversation, setActiveConversation,
  setChatMuted, leaveChat, chatErrorMessage, chatDayLabel, avatarColor, notifyChatChanged,
  Receipt, getReceipts, subscribeToReceipts, messageStatus, joinTypingChannel, TypingPerson, isExpired,
  setChatAdmin, removeChatMember, renameGroupChat, openDirectChat, DISAPPEAR_HOURS,
  ChatMeta, MessageMedia, uploadChatMedia, messagePreview, formatSeconds, reactToMessage, subscribeToReactions,
} from "../utils/chat";
import { blockUser, communityErrorMessage } from "../utils/communities";
import { SkeletonChat } from "../components/Skeleton";
import { BackButton } from "../components/BackButton";
import { useOnlineUsers, useLastSeen, lastSeenLabel } from "../utils/presence";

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
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [held, setHeld] = useState<{ id: string; y: number } | null>(null); // message pressed and held
  const [reactionsOf, setReactionsOf] = useState<string | null>(null); // message whose reactions are listed
  const [viewer, setViewer] = useState<MessageMedia | null>(null);
  const [recording, setRecording] = useState(false);
  // "+" panel (shown where the keyboard was) and photos/videos waiting to be confirmed
  const [attachOpen, setAttachOpen] = useState(false);
  type Picked = { uri: string; type: "image" | "video"; width?: number; height?: number; duration?: number | null; mimeType?: string | null };
  const [picked, setPicked] = useState<Picked[]>([]);
  const [pickedIndex, setPickedIndex] = useState(0);
  const [pickedCaption, setPickedCaption] = useState("");
  // voice notes (switched off on app builds that don't include audio yet)
  const { recorder, durationMillis: recordMs } = useVoiceRecorder();
  const inputRef = useRef<TextInput>(null);
  // how to resend a message that failed (photos / voice notes need their upload again)
  const resend = useRef(new Map<string, () => Promise<ChatMessage>>());

  const membersRef = useRef<ChatMember[]>([]);
  membersRef.current = members;
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const title = summary?.title || route.params?.title || "Chat";
  const kind = summary?.kind || route.params?.kind || "direct";
  const emoji = summary?.emoji ?? route.params?.emoji ?? null;
  const nameOf = useCallback((userId: string) => membersRef.current.find((m) => m.user_id === userId)?.display_name || "Someone", []);
  // Who has Strompulse open right now, and when the other person was last on
  const onlineIds = useOnlineUsers();
  const otherId = kind === "direct" ? summary?.other_user_id || null : null;
  const otherOnline = !!otherId && onlineIds.has(otherId);
  const lastSeen = useLastSeen(otherId, otherOnline);
  const [memberSheet, setMemberSheet] = useState<Pick<ChatMember, "user_id" | "display_name"> & Partial<ChatMember> | null>(null);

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

  // Emoji reactions, as they happen
  const setReactions = useCallback((id: string, reactions: Record<string, string>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, reactions } : m)));
  }, []);
  useEffect(() => subscribeToReactions(conversationId, setReactions), [conversationId]);

  /** Picking the emoji I already used takes it back, like WhatsApp. */
  const react = async (id: string, emoji: string | null) => {
    const m = messages.find((x) => x.id === id);
    if (!m || !me) return;
    const before = m.reactions || {};
    const next = emoji && before[me] !== emoji ? emoji : null;
    const { [me]: _mine, ...others } = before;
    setReactions(id, next ? { ...others, [me]: next } : others);
    try {
      setReactions(id, await reactToMessage(id, next));
    } catch (e) {
      setReactions(id, before);
      Alert.alert("Couldn't react", chatErrorMessage(e));
    }
  };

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

  // Messages disappear 1 hour after they're seen (double blue tick), or 48 hours after sending if never read.
  // seenAt remembers when a message became read while this chat is open (the database keeps the real time).
  const seenAt = useRef(new Map<string, number>()).current;
  useEffect(() => {
    const now = Date.now();
    for (const m of messages) {
      if (seenAt.has(m.id) || m.pending || m.failed) continue;
      if (m.sender_id === me ? messageStatus(m, receipts) === "read" : true) seenAt.set(m.id, now);
    }
  }, [messages, receipts, me]);
  useEffect(() => {
    const expired = (m: ChatMessage) => isExpired(m, seenAt.get(m.id));
    const t = setInterval(() => setMessages((prev) => (prev.some(expired) ? prev.filter((m) => !expired(m)) : prev)), 30000);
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
    resend.current.set(temp.id, send);
    try {
      const saved = await send();
      resend.current.delete(temp.id);
      setMessages((prev) => {
        const already = prev.some((x) => x.id === saved.id);
        return already ? prev.filter((x) => x.id !== temp.id) : prev.map((x) => (x.id === temp.id ? saved : x));
      });
      notifyChatChanged();
    } catch {
      setMessages((prev) => prev.map((x) => (x.id === temp.id ? { ...x, pending: false, failed: true } : x)));
    }
  };

  // The message being replied to, as stored on the reply
  const replyMeta = (): ChatMeta | null =>
    replyTo
      ? { reply: { id: replyTo.id, sender_id: replyTo.sender_id, sender_name: nameOf(replyTo.sender_id), preview: messagePreview(replyTo).slice(0, 160) } }
      : null;

  const onSend = () => {
    const body = text.trim();
    if (!body || !me) return;
    setText("");
    typingRef.current?.stopped();
    const meta = replyMeta();
    setReplyTo(null);
    const temp: ChatMessage = {
      id: `tmp-${Date.now()}`, conversation_id: conversationId, sender_id: me, kind: "text",
      body, meta, lat: null, lng: null, created_at: new Date().toISOString(), pending: true,
    };
    sendWithOptimism(temp, () => sendTextMessage(conversationId, body, meta));
  };

  // ---------- photos, videos & voice notes ----------
  const sendMedia = (type: MessageMedia["type"], uri: string, extra: { width?: number; height?: number; duration?: number | null; mimeType?: string | null } = {}, caption?: string) => {
    if (!me) return;
    const label = (caption || "").trim() || (type === "image" ? "📷 Photo" : type === "video" ? "🎥 Video" : "🎤 Voice message");
    const local: MessageMedia = { type, url: uri, width: extra.width, height: extra.height, duration: extra.duration ? (extra.duration > 1000 ? extra.duration / 1000 : extra.duration) : undefined };
    const meta: ChatMeta = { ...(replyMeta() || {}), media: local };
    setReplyTo(null);
    const temp: ChatMessage = {
      id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, conversation_id: conversationId, sender_id: me, kind: "text",
      body: label, meta, lat: null, lng: null, created_at: new Date().toISOString(), pending: true,
    };
    sendWithOptimism(temp, async () => {
      const media = await uploadChatMedia(conversationId, { uri, type, mimeType: extra.mimeType, width: extra.width, height: extra.height, duration: extra.duration });
      return sendTextMessage(conversationId, label, { ...meta, media });
    });
  };

  const toPicked = (a: ImagePicker.ImagePickerAsset): Picked | null => {
    if (a.fileSize && a.fileSize > 50 * 1024 * 1024) return null;
    const isVideo = a.type === "video" || (a.mimeType || "").startsWith("video");
    return { uri: a.uri, type: isVideo ? "video" : "image", width: a.width, height: a.height, duration: a.duration, mimeType: a.mimeType };
  };

  // Add to the photos waiting to be confirmed, then show the preview
  const addPicked = (assets: ImagePicker.ImagePickerAsset[]) => {
    const list = assets.map(toPicked);
    if (list.some((x) => !x)) Alert.alert("Some files skipped", "Photos and videos must be under 50 MB.");
    const ok = list.filter(Boolean) as Picked[];
    if (!ok.length) return;
    setAttachOpen(false);
    setPicked((prev) => {
      const next = [...prev, ...ok].slice(0, 10);
      setPickedIndex(prev.length ? Math.min(prev.length, next.length - 1) : 0);
      return next;
    });
  };

  const onPickMedia = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Photos needed", "Allow Strompulse to use your photos to send pictures and videos."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: (ImagePicker as any).MediaType ? (["images", "videos"] as any) : ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, 10 - picked.length),
      orderedSelection: true,
      quality: 0.8,
      videoMaxDuration: 180,
    });
    if (res.canceled || !res.assets?.length) return;
    addPicked(res.assets);
  };

  const onTakePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert("Camera needed", "Allow Strompulse to use the camera to send photos."); return; }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (res.canceled || !res.assets?.length) return;
    addPicked(res.assets);
  };

  const onRecordVideo = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert("Camera needed", "Allow Strompulse to use the camera to record videos."); return; }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: (ImagePicker as any).MediaType ? (["videos"] as any) : ImagePicker.MediaTypeOptions.Videos,
      videoMaxDuration: 180,
      quality: 0.8,
    });
    if (res.canceled || !res.assets?.length) return;
    addPicked(res.assets);
  };

  const sendPicked = () => {
    const list = picked;
    const caption = pickedCaption.trim();
    setPicked([]);
    setPickedCaption("");
    setPickedIndex(0);
    // one message per photo / video, caption on the first, in the order they were picked
    list.forEach((m, i) => setTimeout(() => sendMedia(m.type, m.uri, m, i === 0 ? caption : undefined), i * 40));
  };

  const removePicked = (i: number) => {
    setPicked((prev) => {
      const next = prev.filter((_, j) => j !== i);
      setPickedIndex((cur) => Math.max(0, Math.min(cur > i ? cur - 1 : cur, next.length - 1)));
      return next;
    });
  };

  const toggleAttach = () => {
    if (attachOpen) { setAttachOpen(false); setTimeout(() => inputRef.current?.focus(), 50); return; }
    Keyboard.dismiss();
    setAttachOpen(true);
  };

  const startRecording = async () => {
    if (!recorder || !ExpoAudio) {
      Alert.alert("Update Strompulse", "Voice notes need the latest version of the app.");
      return;
    }
    try {
      const perm = await ExpoAudio.requestRecordingPermissionsAsync();
      if (!perm.granted) { Alert.alert("Microphone needed", "Allow Strompulse to use the microphone to record voice notes."); return; }
      await ExpoAudio.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      typingRef.current?.typing();
    } catch {
      Alert.alert("Couldn't record", "Something went wrong starting the recording. Try again.");
    }
  };

  const stopRecording = async (send: boolean) => {
    if (!recorder) { setRecording(false); return; }
    const ms = recordMs;
    try { await recorder.stop(); } catch {}
    setRecording(false);
    typingRef.current?.stopped();
    ExpoAudio?.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    const uri = recorder.uri;
    if (!send || !uri) return;
    if (ms < 800) { Alert.alert("Too short", "Hold on a little longer to record a voice note."); return; }
    sendMedia("voice", uri, { duration: ms / 1000, mimeType: "audio/mp4" });
  };

  const retry = (m: ChatMessage) => {
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    const temp = { ...m, id: `tmp-${Date.now()}`, pending: true, failed: false, created_at: new Date().toISOString() };
    const stored = resend.current.get(m.id);
    resend.current.delete(m.id);
    sendWithOptimism(temp, stored || (() =>
      m.kind === "location" && m.lat != null && m.lng != null
        ? sendLocationMessage(conversationId, m.lat, m.lng, m.body || undefined)
        : sendTextMessage(conversationId, m.body || "", m.meta || null)
    ));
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
    setMemberSheet(m);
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

  const othersOnline = members.filter((m) => m.user_id !== me && onlineIds.has(m.user_id));
  const headerSubtitle = useMemo(() => {
    if (kind === "direct") return otherOnline ? "online" : lastSeenLabel(lastSeen) || "Tap for info";
    if (members.length) {
      const names = othersOnline.map((m) => m.display_name.split(" ")[0]);
      const on = names.length === 0 ? "" : names.length <= 2 ? ` · ${names.join(", ")} online` : ` · ${names.length} online`;
      return `${members.length} members${on}`;
    }
    return "Tap for info";
  }, [kind, members, me, onlineIds, otherOnline, lastSeen]);
  const subtitleGreen = kind === "direct" ? otherOnline : othersOnline.length > 0;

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

    const onHold = item.pending || item.failed ? undefined : (e: any) => setHeld({ id: item.id, y: e.nativeEvent.pageY });
    const opens = item.failed || item.kind === "location" || item.kind === "post";

    const meta = (
      <XStack alignItems="center" gap={4} alignSelf="flex-end" marginTop={3}>
        <TText fontFamily="Chirp-Medium" fontSize={10} color={metaColor}>{item.failed ? "Not sent" : timeOf(item.created_at)}</TText>
        {mine && <Ticks status={messageStatus(item, receipts)} color={metaColor} />}
      </XStack>
    );

    return (
      <YStack>
        {dayChip}
        <SwipeToReply
          enabled={!item.pending && !item.failed}
          iconBg={isDarkMode ? "#1F2622" : theme.soft}
          iconColor={theme.textSecondary}
          onReply={() => { setReplyTo(item); setTimeout(() => inputRef.current?.focus(), 150); }}
        >
        <XStack justifyContent={mine ? "flex-end" : "flex-start"} marginTop={showName ? 8 : 3} paddingHorizontal={12} backgroundColor={held?.id === item.id ? "rgba(16,190,126,0.16)" : "transparent"}>
          {!mine && kind !== "direct" && (
            <YStack width={28} marginRight={6} justifyContent="flex-end">
              {showName && (
                <TouchableOpacity onPress={() => setMemberSheet({ user_id: item.sender_id, display_name: senderName })} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                  <Avatar name={senderName} userId={item.sender_id} size={28} />
                </TouchableOpacity>
              )}
            </YStack>
          )}
          <TouchableOpacity
            activeOpacity={opens ? 0.7 : 1}
            onLongPress={onHold}
            delayLongPress={300}
            onPress={!opens ? undefined : () =>
              item.failed ? retry(item)
              : item.kind === "post" && item.meta ? (item.meta.reel_id ? navigation.navigate("ReelsScreen", { tab: "reels", reelId: item.meta.reel_id }) : item.meta.community_id ? navigation.navigate("CommunityDetailScreen", { communityId: item.meta.community_id, name: (item.meta.title || "").replace(/ community$/, "") }) : item.meta.news_id ? navigation.navigate("NewsDetailScreen", { newsId: item.meta.news_id }) : navigation.navigate("PostDetailScreen", { postId: item.meta.post_id }))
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
              {showName && (
                <TouchableOpacity onPress={() => setMemberSheet({ user_id: item.sender_id, display_name: senderName })} hitSlop={{ top: 6, bottom: 4, left: 4, right: 12 }} style={{ alignSelf: "flex-start" }}>
                  <TText fontFamily="Chirp-Bold" fontSize={11} color={avatarColor(senderName)} marginBottom={2}>{senderName}</TText>
                </TouchableOpacity>
              )}
              {!!item.meta?.reply && <ReplyQuote reply={item.meta.reply} mine={mine} meId={me} textColor={textColor} />}
              {item.meta?.media ? (
                item.meta.media.type === "voice" ? (
                  <VoiceBubble media={item.meta.media} mine={mine} textColor={textColor} subColor={metaColor} onLongPress={onHold} />
                ) : (
                  <YStack>
                    <MediaBubble media={item.meta.media} uploading={item.pending} onLongPress={onHold} onOpen={() => setViewer(item.meta!.media!)} />
                    {!!item.body && !/^(📷 Photo|🎥 Video)$/.test(item.body) && (
                      <TText fontFamily="Chirp-Regular" fontSize={14.5} color={textColor} lineHeight={20} marginTop={4}>{item.body}</TText>
                    )}
                  </YStack>
                )
              ) : item.kind === "post" && item.meta ? (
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
                        <Feather name={item.meta.news_id ? "zap" : item.meta.reel_id ? "film" : item.meta.community_id ? "map-pin" : "users"} size={10} color={mine ? "#FFF" : "#10BE7E"} />
                        <TText fontFamily="Chirp-Bold" fontSize={10} color={mine ? "#FFF" : "#10BE7E"} numberOfLines={1}>{item.meta.community_name || "Community post"}</TText>
                      </XStack>
                      <TText fontFamily="Chirp-Heavy" fontSize={14} color={textColor} numberOfLines={2}>{item.meta.title}</TText>
                      {!!item.meta.excerpt && <TText fontFamily="Chirp-Medium" fontSize={12} color={metaColor} numberOfLines={2} marginTop={2}>{item.meta.excerpt}</TText>}
                      <TText fontFamily="Chirp-Bold" fontSize={11} color={mine ? "#FFF" : "#10BE7E"} marginTop={6}>{item.meta.reel_id ? "Watch reel ›" : item.meta.community_id ? "Open community ›" : "View post ›"}</TText>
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
            <ReactionBadge reactions={item.reactions} mine={mine} onPress={() => setReactionsOf(item.id)} />
            {item.failed && (
              <TText fontFamily="Chirp-Medium" fontSize={10} color="#EF4444" alignSelf="flex-end" marginTop={2}>Tap to retry</TText>
            )}
          </TouchableOpacity>
        </XStack>
        </SwipeToReply>
      </YStack>
    );
  };

  const headerAvatar = kind === "direct" ? (
    <YStack>
      <Avatar name={title} userId={summary?.other_user_id} size={40} />
      {otherOnline && <YStack position="absolute" right={0} bottom={0} width={12} height={12} borderRadius={6} backgroundColor="#22C55E" borderWidth={2} borderColor={cardBg} />}
    </YStack>
  ) : (
    <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center">
      <TText fontSize={19}>{emoji || (kind === "community" ? "👥" : "💬")}</TText>
    </YStack>
  );


  // Someone's info card (tap a name or photo in a group, or a member in Chat info) — like WhatsApp
  const memberSheetEl = memberSheet ? (() => {
    const m = memberSheet;
    const full = members.find((x) => x.user_id === m.user_id) || m;
    const first = (m.display_name || "them").split(" ")[0];
    const on = onlineIds.has(m.user_id);
    const role = full.is_creator ? "Group creator" : full.is_admin ? "Group admin" : kind === "direct" ? "" : "Member";
    const Row = ({ icon, label, color, onPress }: { icon: any; label: string; color?: string; onPress: () => void }) => (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        <XStack alignItems="center" paddingVertical={14} paddingHorizontal={16} borderTopWidth={1} borderColor={divider}>
          <Feather name={icon} size={17} color={color || theme.textPrimary} style={{ marginRight: 12 }} />
          <TText flex={1} fontFamily="Chirp-Bold" fontSize={14} color={color || theme.textPrimary}>{label}</TText>
        </XStack>
      </TouchableOpacity>
    );
    return (
      <YStack position="absolute" top={0} left={0} right={0} bottom={0} zIndex={50}>
        <TouchableOpacity activeOpacity={1} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={() => setMemberSheet(null)} />
        <YStack backgroundColor={cardBg} borderTopLeftRadius={26} borderTopRightRadius={26} paddingBottom={34}>
          <YStack alignSelf="center" width={40} height={5} borderRadius={3} backgroundColor={divider} marginTop={8} />
          <YStack alignItems="center" paddingTop={14} paddingBottom={16}>
            <YStack>
              <Avatar name={m.display_name} userId={m.user_id} size={78} />
              {on && <YStack position="absolute" right={2} bottom={2} width={18} height={18} borderRadius={9} backgroundColor="#22C55E" borderWidth={3} borderColor={cardBg} />}
            </YStack>
            <TText fontFamily="Chirp-Heavy" fontSize={19} color={theme.textPrimary} marginTop={10}>{m.display_name}</TText>
            <TText fontFamily="Chirp-Medium" fontSize={12} color={on ? "#10BE7E" : theme.textSecondary} marginTop={2}>
              {[on ? "online" : null, role || null].filter(Boolean).join(" · ") || " "}
            </TText>
          </YStack>
          {m.user_id !== me && <Row icon="message-circle" label={`Message ${first}`} color="#10BE7E" onPress={() => { setMemberSheet(null); messageMember(full as ChatMember); }} />}
          <Row icon="user" label="View profile & posts" onPress={() => { setMemberSheet(null); setInfoOpen(false); navigation.navigate("UserProfileScreen", { userId: m.user_id, name: m.display_name }); }} />
          {kind === "group" && amAdmin && m.user_id !== me && !full.is_creator && (
            <>
              <Row
                icon="shield"
                label={full.is_admin ? "Dismiss as admin" : "Make group admin"}
                onPress={() => { setMemberSheet(null); runAdmin(() => setChatAdmin(conversationId, m.user_id, !full.is_admin)); }}
              />
              <Row
                icon="user-x"
                label="Remove from group"
                color="#EF4444"
                onPress={() => {
                  setMemberSheet(null);
                  Alert.alert("Remove from group?", `${m.display_name} will stop getting messages from "${title}".`, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Remove", style: "destructive", onPress: () => runAdmin(() => removeChatMember(conversationId, m.user_id)) },
                  ]);
                }}
              />
            </>
          )}
        </YStack>
      </YStack>
    );
  })() : null;

  const canSend = text.trim().length > 0;
  const heldMsg = held ? messages.find((m) => m.id === held.id) : undefined;
  const heldIsText = heldMsg?.kind === "text" && !!heldMsg.body && !heldMsg.meta?.media;
  const listed = reactionsOf ? messages.find((m) => m.id === reactionsOf)?.reactions : null;

  return (
    <YStack flex={1} backgroundColor={pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        {/* Header */}
        <XStack alignItems="center" paddingHorizontal={14} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10} backgroundColor={cardBg} borderBottomWidth={1} borderBottomColor={divider}>
          <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 6 }} />
          <TouchableOpacity style={{ flex: 1, flexDirection: "row", alignItems: "center" }} activeOpacity={0.8} onPress={() => { refreshMeta(); setInfoOpen(true); }}>
            {headerAvatar}
            <YStack marginLeft={10} flex={1}>
              <TText fontFamily="Chirp-Heavy" fontSize={16} color={theme.textPrimary} numberOfLines={1}>{title}</TText>
              <TText fontFamily={typingLabel ? "Chirp-Bold" : "Chirp-Medium"} fontSize={11} color={typingLabel || subtitleGreen ? "#10BE7E" : theme.textSecondary} numberOfLines={1}>{typingLabel || headerSubtitle}</TText>
            </YStack>
          </TouchableOpacity>
          {summary?.muted && <Feather name="bell-off" size={16} color={theme.textSecondary} style={{ marginRight: 6 }} />}
        </XStack>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          {loading ? (
            <SkeletonChat />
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
                    {kind !== "direct" && <Avatar name={typingPeople[0].name} userId={typingPeople[0].user_id} size={28} />}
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
                      <TText fontFamily="Chirp-Medium" fontSize={11} color={isDarkMode ? "#FACC15" : "#854D0E"} textAlign="center">Messages disappear 1 hour after they're read.</TText>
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
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} textAlign="center">Say hi 👋 or share your location.{"\n"}Messages disappear 1 hour after they're read.</TText>
                </YStack>
              }
            />
          )}

          {/* Replying to… */}
          {!!replyTo && (
            <XStack alignItems="center" paddingHorizontal={12} paddingTop={8} backgroundColor={cardBg} borderTopWidth={1} borderTopColor={divider} gap={10}>
              <XStack flex={1} borderRadius={10} overflow="hidden" backgroundColor={isDarkMode ? "#1F2622" : theme.soft}>
                <YStack width={4} backgroundColor={replyTo.sender_id === me ? "#10BE7E" : avatarColor(nameOf(replyTo.sender_id))} />
                <YStack paddingHorizontal={10} paddingVertical={7} flex={1}>
                  <TText fontFamily="Chirp-Bold" fontSize={12} color={replyTo.sender_id === me ? "#10BE7E" : avatarColor(nameOf(replyTo.sender_id))} numberOfLines={1}>
                    {replyTo.sender_id === me ? "Replying to yourself" : `Replying to ${nameOf(replyTo.sender_id)}`}
                  </TText>
                  <TText fontFamily="Chirp-Regular" fontSize={12.5} color={theme.textSecondary} numberOfLines={1}>{messagePreview(replyTo)}</TText>
                </YStack>
              </XStack>
              <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Feather name="x" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            </XStack>
          )}

          {/* Composer */}
          <XStack alignItems="flex-end" paddingHorizontal={10} paddingTop={8} paddingBottom={Platform.OS === "ios" ? 8 : 12} backgroundColor={cardBg} borderTopWidth={replyTo ? 0 : 1} borderTopColor={divider} gap={8}>
            {recording ? (
              <>
                <TouchableOpacity onPress={() => stopRecording(false)} style={{ paddingBottom: 4 }}>
                  <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(239,68,68,0.15)" : "#FEE2E2"} justifyContent="center" alignItems="center">
                    <Feather name="trash-2" size={18} color="#EF4444" />
                  </YStack>
                </TouchableOpacity>
                <XStack flex={1} minHeight={44} alignItems="center" gap={8} paddingHorizontal={14} borderRadius={22} backgroundColor={isDarkMode ? "#1F2622" : theme.soft}>
                  <YStack width={10} height={10} borderRadius={5} backgroundColor="#EF4444" />
                  <TText fontFamily="Chirp-Bold" fontSize={15} color={theme.textPrimary}>{formatSeconds(recordMs / 1000)}</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={12.5} color={theme.textSecondary}>Recording…</TText>
                </XStack>
                <TouchableOpacity onPress={() => stopRecording(true)} style={{ paddingBottom: 2 }}>
                  <YStack width={44} height={44} borderRadius={22} justifyContent="center" alignItems="center">
                    <GradientFill radius={22} />
                    <Feather name="send" size={18} color="#FFF" />
                  </YStack>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity onPress={toggleAttach} disabled={sharingLocation} style={{ paddingBottom: 4 }}>
                  <YStack width={40} height={40} borderRadius={20} backgroundColor={attachOpen ? "#10BE7E" : (isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5")} justifyContent="center" alignItems="center">
                    {sharingLocation ? <ActivityIndicator size="small" color="#10BE7E" /> : <Feather name={attachOpen ? "x" : "plus"} size={20} color={attachOpen ? "#FFF" : "#10BE7E"} />}
                  </YStack>
                </TouchableOpacity>
                <YStack flex={1} backgroundColor={isDarkMode ? "#1F2622" : theme.soft} borderRadius={22} paddingHorizontal={14} paddingVertical={Platform.OS === "ios" ? 10 : 4} minHeight={44} justifyContent="center">
                  <TextInput
                    ref={inputRef}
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
                    onFocus={() => setAttachOpen(false)}
                    multiline
                    maxLength={2000}
                  />
                </YStack>
                {/* Voice note — always beside send */}
                <TouchableOpacity onPress={startRecording} style={{ paddingBottom: 2 }}>
                  <YStack width={44} height={44} borderRadius={22} justifyContent="center" alignItems="center" backgroundColor={isDarkMode ? "rgba(16,190,126,0.14)" : "#ECFDF5"}>
                    <Feather name="mic" size={20} color="#10BE7E" />
                  </YStack>
                </TouchableOpacity>
                <TouchableOpacity onPress={onSend} disabled={!canSend} style={{ paddingBottom: 2 }}>
                  <YStack width={44} height={44} borderRadius={22} justifyContent="center" alignItems="center" backgroundColor={canSend ? undefined : (isDarkMode ? "#252C28" : "#CBD5E1")}>
                    {canSend && <GradientFill radius={22} />}
                    <Feather name="send" size={18} color="#FFF" />
                  </YStack>
                </TouchableOpacity>
              </>
            )}
          </XStack>

          {attachOpen && !recording && (
            <XStack flexWrap="wrap" backgroundColor={cardBg} paddingHorizontal={10} paddingTop={18} paddingBottom={Platform.OS === "ios" ? 26 : 18} rowGap={18}>
              {[
                { label: "Photos", icon: "image", color: "#3B82F6", onPress: onPickMedia },
                { label: "Camera", icon: "camera", color: "#64748B", onPress: onTakePhoto },
                { label: "Video", icon: "video", color: "#8B5CF6", onPress: onRecordVideo },
                { label: "Location", icon: "map-pin", color: "#10BE7E", onPress: () => { setAttachOpen(false); onShareLocation(); } },
              ].map((o) => (
                <TouchableOpacity key={o.label} onPress={o.onPress} style={{ width: "25%", alignItems: "center" }} activeOpacity={0.8}>
                  <YStack width={60} height={60} borderRadius={30} backgroundColor={isDarkMode ? "#1F2622" : theme.soft} justifyContent="center" alignItems="center">
                    <Feather name={o.icon as any} size={24} color={o.color} />
                  </YStack>
                  <TText fontFamily="Chirp-Medium" fontSize={12.5} color={theme.textPrimary} marginTop={7}>{o.label}</TText>
                </TouchableOpacity>
              ))}
            </XStack>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Picked photos / videos: look, add a caption, remove, then send */}
      {/* Press and hold a message: emojis, reply, copy */}
      {held && heldMsg && (
        <ReactionBar
          y={held.y}
          mine={heldMsg.sender_id === me}
          current={me ? heldMsg.reactions?.[me] : undefined}
          onReact={(e) => { setHeld(null); react(heldMsg.id, e); }}
          onReply={() => { setHeld(null); setReplyTo(heldMsg); setTimeout(() => inputRef.current?.focus(), 350); }}
          onCopy={heldIsText ? () => { setHeld(null); Clipboard.setStringAsync(heldMsg.body!).catch(() => {}); } : undefined}
          onClose={() => setHeld(null)}
        />
      )}
      {reactionsOf && !!listed && Object.keys(listed).length > 0 && (
        <ReactionList
          reactions={listed}
          meId={me}
          nameOf={nameOf}
          onRemoveMine={() => { const id = reactionsOf; setReactionsOf(null); react(id, null); }}
          onClose={() => setReactionsOf(null)}
        />
      )}

      <Modal visible={picked.length > 0} animationType="slide" onRequestClose={() => setPicked([])}>
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: "#000" }} behavior="padding">
          <SafeAreaView style={{ flex: 1 }}>
            <XStack alignItems="center" justifyContent="space-between" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
              <TouchableOpacity onPress={() => { setPicked([]); setPickedCaption(""); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Feather name="x" size={26} color="#FFF" />
              </TouchableOpacity>
              <TText fontFamily="Chirp-Bold" fontSize={15} color="#FFF">{picked.length} selected</TText>
              <TouchableOpacity onPress={() => picked[pickedIndex] && removePicked(pickedIndex)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Feather name="trash-2" size={22} color="#FFF" />
              </TouchableOpacity>
            </XStack>

            <YStack flex={1} justifyContent="center" alignItems="center">
              {picked[pickedIndex] && (picked[pickedIndex].type === "image" ? (
                <Image source={{ uri: picked[pickedIndex].uri }} style={{ width: Dimensions.get("window").width, height: "100%" }} resizeMode="contain" />
              ) : (
                <YStack alignItems="center" gap={10}>
                  <YStack width={84} height={84} borderRadius={42} backgroundColor="rgba(255,255,255,0.15)" justifyContent="center" alignItems="center">
                    <Feather name="video" size={36} color="#FFF" />
                  </YStack>
                  <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">Video{picked[pickedIndex].duration ? ` · ${formatSeconds((picked[pickedIndex].duration as number) > 1000 ? (picked[pickedIndex].duration as number) / 1000 : (picked[pickedIndex].duration as number))}` : ""}</TText>
                </YStack>
              ))}
            </YStack>

            {/* thumbnails + add more */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingVertical: 10 }}>
              {picked.map((m, i) => (
                <TouchableOpacity key={m.uri + i} onPress={() => setPickedIndex(i)} activeOpacity={0.85}>
                  <YStack width={58} height={58} borderRadius={10} overflow="hidden" borderWidth={2} borderColor={i === pickedIndex ? "#10BE7E" : "transparent"} backgroundColor="#222" justifyContent="center" alignItems="center">
                    {m.type === "image" ? <Image source={{ uri: m.uri }} style={{ width: 58, height: 58 }} /> : <Feather name="video" size={20} color="#FFF" />}
                  </YStack>
                </TouchableOpacity>
              ))}
              {picked.length < 10 && (
                <TouchableOpacity onPress={onPickMedia} activeOpacity={0.85}>
                  <YStack width={58} height={58} borderRadius={10} borderWidth={1.5} borderColor="rgba(255,255,255,0.5)" borderStyle="dashed" justifyContent="center" alignItems="center">
                    <Feather name="plus" size={22} color="#FFF" />
                  </YStack>
                </TouchableOpacity>
              )}
            </ScrollView>

            {/* caption + send */}
            <XStack alignItems="flex-end" gap={10} paddingHorizontal={12} paddingTop={6} paddingBottom={Platform.OS === "ios" ? 10 : 16}>
              <YStack flex={1} backgroundColor="#1F2622" borderRadius={22} paddingHorizontal={14} paddingVertical={Platform.OS === "ios" ? 10 : 4} minHeight={44} justifyContent="center">
                <TextInput
                  value={pickedCaption}
                  onChangeText={setPickedCaption}
                  placeholder="Add a caption…"
                  placeholderTextColor="#94A3B8"
                  style={{ fontFamily: "Chirp-Regular", fontSize: 15, color: "#FFF", maxHeight: 90 }}
                  multiline
                  maxLength={1000}
                />
              </YStack>
              <TouchableOpacity onPress={sendPicked}>
                <YStack width={50} height={50} borderRadius={25} justifyContent="center" alignItems="center">
                  <GradientFill radius={25} />
                  <Feather name="send" size={20} color="#FFF" />
                </YStack>
              </TouchableOpacity>
            </XStack>
            {!!replyTo && (
              <TText fontFamily="Chirp-Medium" fontSize={11.5} color="#94A3B8" textAlign="center" paddingBottom={8}>Replying to {replyTo.sender_id === me ? "yourself" : nameOf(replyTo.sender_id)}</TText>
            )}
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      <MediaViewer
        visible={!!viewer}
        media={viewer && viewer.type !== "voice" ? [{ type: viewer.type, url: viewer.url }] : []}
        startIndex={0}
        onClose={() => setViewer(null)}
      />

      {/* Chat info */}
      <Modal visible={infoOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setInfoOpen(false)}>
        <YStack flex={1} backgroundColor={isDarkMode ? "#0E110F" : theme.pageBg}>
          <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={20} paddingTop={20} paddingBottom={10}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={theme.textPrimary}>Chat info</TText>
            <TouchableOpacity onPress={() => setInfoOpen(false)}><Feather name="x" size={22} color={theme.textPrimary} /></TouchableOpacity>
          </XStack>
          <ScrollBox contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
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
                    Tap someone to message them or see their profile. As an admin you can also make them admin or remove them.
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
                      <YStack marginRight={10}>
                        <Avatar name={m.display_name} userId={m.user_id} size={34} />
                        {m.user_id !== me && onlineIds.has(m.user_id) && <YStack position="absolute" right={-1} bottom={-1} width={11} height={11} borderRadius={6} backgroundColor="#22C55E" borderWidth={2} borderColor={cardBg} />}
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
          </ScrollBox>
          {infoOpen && memberSheetEl}
        </YStack>
      </Modal>
      {!infoOpen && memberSheetEl}
    </YStack>
  );
};

export default ChatScreen;
