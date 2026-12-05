// src/components/FloatingChatButton.tsx
// Drops a banner from the top when a new chat message arrives, and marks messages as
// delivered (grey ✓✓ for the sender). Rendered once in App.tsx, outside the navigators.
// The floating bubble is switched off — chats now open from the button at the top right
// of the Communities tab. Set SHOW_FLOATING_BUBBLE to true to bring it back.
import React, { useEffect, useRef, useState } from "react";
import {
  Animated, PanResponder, Dimensions, Platform, StatusBar, TouchableOpacity, Vibration, Keyboard, View,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StackActions } from "@react-navigation/native";
import { useTheme } from "../theme/ThemeContext";
import AuthService from "../services/authService";
import {
  ChatMessage, getMyUserId, clearChatIdentity, syncMyChatProfile, subscribeToAllMessages, notifyChatChanged,
  getActiveConversation, listChats, useChatUnreadTotal, avatarColor, markChatsDelivered,
} from "../utils/chat";

const SHOW_FLOATING_BUBBLE = false;
const SIZE = 56;
const MARGIN = 14;
const POS_KEY = "strompulse_chat_bubble_pos";
// Screens where the bubble would be in the way
const HIDDEN_ON = new Set(["ChatListScreen", "Messages", "ChatScreen", "NewChatScreen"]);

type Toast = { conversationId: string; title: string; body: string; emoji: string | null; kind: string };

const FloatingChatButton = ({ navigationRef, currentRoute }: { navigationRef: any; currentRoute?: string }) => {
  const { theme, isDarkMode } = useTheme();
  const unread = useChatUnreadTotal();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const { width: W, height: H } = Dimensions.get("window");
  // Default: right side, just above the floating tab bar
  const defaultY = H - (Platform.OS === "ios" ? 36 : 24) - 72 - SIZE - 24;
  const pos = useRef(new Animated.ValueXY({ x: W - SIZE - MARGIN, y: defaultY })).current;
  const posValue = useRef({ x: W - SIZE - MARGIN, y: defaultY });
  const dragged = useRef(false);

  const toastY = useRef(new Animated.Value(-200)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meRef = useRef<string | null>(null);

  // ---------- restore saved position ----------
  useEffect(() => {
    AsyncStorage.getItem(POS_KEY).then((raw) => {
      if (!raw) return;
      try {
        const p = JSON.parse(raw);
        const x = p.side === "left" ? MARGIN : W - SIZE - MARGIN;
        const y = Math.min(Math.max(p.y ?? defaultY, 80), H - SIZE - 40);
        pos.setValue({ x, y });
        posValue.current = { x, y };
      } catch {}
    }).catch(() => {});
  }, []);

  // ---------- drag (tap still opens chats) ----------
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
      onPanResponderGrant: () => {
        dragged.current = false;
        pos.setOffset({ x: posValue.current.x, y: posValue.current.y });
        pos.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: (e, g) => {
        if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) dragged.current = true;
        Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false })(e, g);
      },
      onPanResponderRelease: (_, g) => {
        pos.flattenOffset();
        if (!dragged.current) {
          // It was a tap
          pos.setValue(posValue.current);
          openChats();
          return;
        }
        const rawX = posValue.current.x + g.dx;
        const rawY = posValue.current.y + g.dy;
        const side = rawX + SIZE / 2 < W / 2 ? "left" : "right";
        const x = side === "left" ? MARGIN : W - SIZE - MARGIN;
        const y = Math.min(Math.max(rawY, 80), H - SIZE - 40);
        posValue.current = { x, y };
        Animated.spring(pos, { toValue: { x, y }, useNativeDriver: false, friction: 7 }).start();
        AsyncStorage.setItem(POS_KEY, JSON.stringify({ side, y })).catch(() => {});
      },
    })
  ).current;

  // ---------- hide while typing ----------
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // ---------- my name for others + live messages ----------
  useEffect(() => {
    clearChatIdentity();
    let off: (() => void) | null = null;
    (async () => {
      meRef.current = await getMyUserId();
      try {
        const session = await AuthService.getCurrentSession();
        const local = await AsyncStorage.getItem("global_name");
        const name = (session?.user as any)?.full_name || local;
        if (name) syncMyChatProfile(name).catch(() => {});
      } catch {}
      off = subscribeToAllMessages(onIncoming);
      markChatsDelivered();
    })();
    return () => {
      off?.();
      clearChatIdentity();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const onIncoming = async (m: ChatMessage) => {
    notifyChatChanged(m);
    if (m.kind === "system" || m.sender_id === meRef.current) return;
    markChatsDelivered(); // the sender sees grey ✓✓
    if (getActiveConversation() === m.conversation_id) return; // already looking at it
    const { chats } = await listChats();
    const chat = chats.find((c) => c.id === m.conversation_id);
    if (!chat || chat.muted) return;
    const preview = m.kind === "location" ? "📍 Shared a location" : m.kind === "post" ? `📰 Shared a post: ${m.body || ""}` : (m.body || "");
    const sender = chat.last_sender_name || "New message";
    showToast({
      conversationId: chat.id,
      kind: chat.kind,
      emoji: chat.emoji,
      title: chat.kind === "direct" ? chat.title : `${chat.emoji ? chat.emoji + " " : ""}${chat.title}`,
      body: chat.kind === "direct" ? preview : `${sender.split(" ")[0]}: ${preview}`,
    });
  };

  // ---------- banner ----------
  const showToast = (t: Toast) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(t);
    Vibration.vibrate(60);
    toastY.setValue(-200);
    Animated.spring(toastY, { toValue: 0, useNativeDriver: true, friction: 8, tension: 60 }).start();
    toastTimer.current = setTimeout(hideToast, 4500);
  };
  const hideToast = () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    Animated.timing(toastY, { toValue: -200, duration: 220, useNativeDriver: true }).start(() => setToast(null));
  };

  const openChats = () => {
    if (!navigationRef?.isReady?.()) return;
    navigationRef.navigate("ChatListScreen");
  };
  const openToastChat = () => {
    if (!toast || !navigationRef?.isReady?.()) return;
    const params = { conversationId: toast.conversationId, title: toast.title, kind: toast.kind, emoji: toast.emoji };
    hideToast();
    if (currentRoute === "ChatScreen") navigationRef.dispatch(StackActions.replace("ChatScreen", params));
    else navigationRef.navigate("ChatScreen", params);
  };

  const showBubble = SHOW_FLOATING_BUBBLE && !HIDDEN_ON.has(currentRoute || "") && !keyboardOpen;
  const topInset = Platform.OS === "ios" ? 54 : (StatusBar.currentHeight || 24) + 8;

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, elevation: 9999 }}>
      {showBubble && (
        <Animated.View
          {...pan.panHandlers}
          style={{
            position: "absolute",
            width: SIZE,
            height: SIZE,
            transform: [{ translateX: pos.x }, { translateY: pos.y }],
          }}
        >
          <YStack
            width={SIZE} height={SIZE} borderRadius={SIZE / 2} backgroundColor="#10BE7E"
            justifyContent="center" alignItems="center"
            borderWidth={2} borderColor={isDarkMode ? "#0E110F" : "#FFFFFF"}
            shadowColor="#000" shadowOpacity={0.25} shadowRadius={10} shadowOffset={{ width: 0, height: 5 }} elevation={10}
          >
            <Feather name="message-circle" size={25} color="#FFFFFF" />
            {unread > 0 && (
              <YStack
                position="absolute" top={-4} right={-4} minWidth={22} height={22} borderRadius={11}
                backgroundColor="#EF4444" justifyContent="center" alignItems="center" paddingHorizontal={5}
                borderWidth={2} borderColor={isDarkMode ? "#0E110F" : "#FFFFFF"}
              >
                <TText fontFamily="Chirp-Heavy" fontSize={10} color="#FFFFFF">{unread > 99 ? "99+" : unread}</TText>
              </YStack>
            )}
          </YStack>
        </Animated.View>
      )}

      {toast && (
        <Animated.View style={{ position: "absolute", top: topInset, left: 12, right: 12, transform: [{ translateY: toastY }] }}>
          <TouchableOpacity activeOpacity={0.92} onPress={openToastChat}>
            <XStack
              backgroundColor={isDarkMode ? "#1F2622" : "#FFFFFF"} borderRadius={20} padding={12} alignItems="center"
              borderWidth={1} borderColor={isDarkMode ? "#252C28" : theme.divider}
              shadowColor="#000" shadowOpacity={0.18} shadowRadius={16} shadowOffset={{ width: 0, height: 8 }} elevation={12}
            >
              {toast.kind === "direct" ? (
                <YStack width={42} height={42} borderRadius={21} backgroundColor={avatarColor(toast.title)} justifyContent="center" alignItems="center" marginRight={12}>
                  <TText fontFamily="Chirp-Heavy" fontSize={16} color="#FFF">{toast.title.charAt(0).toUpperCase()}</TText>
                </YStack>
              ) : (
                <YStack width={42} height={42} borderRadius={21} backgroundColor={isDarkMode ? "rgba(16,190,126,0.15)" : "#ECFDF5"} justifyContent="center" alignItems="center" marginRight={12}>
                  <TText fontSize={19}>{toast.emoji || "💬"}</TText>
                </YStack>
              )}
              <YStack flex={1} paddingRight={6}>
                <XStack alignItems="center" gap={6}>
                  <Feather name="message-circle" size={11} color="#10BE7E" />
                  <TText fontFamily="Chirp-Bold" fontSize={10} color="#10BE7E" letterSpacing={0.6}>NEW MESSAGE</TText>
                </XStack>
                <TText fontFamily="Chirp-Heavy" fontSize={14} color={theme.textPrimary} numberOfLines={1} marginTop={1}>{toast.title}</TText>
                <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} numberOfLines={2}>{toast.body}</TText>
              </YStack>
              <TouchableOpacity onPress={hideToast} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Feather name="x" size={16} color={theme.textSecondary} />
              </TouchableOpacity>
            </XStack>
          </TouchableOpacity>
        </Animated.View>
      )}
    </View>
  );
};

export default FloatingChatButton;
