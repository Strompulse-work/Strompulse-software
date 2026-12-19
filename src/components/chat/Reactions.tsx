// src/components/chat/Reactions.tsx — emoji reactions on chat messages, like WhatsApp:
// press and hold a message → emoji bar (plus Reply / Copy) · small emoji badge under the message ·
// tap the badge → who reacted, and take back your own.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { ScrollBox } from "../ScrollList";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { Avatar } from "../community/ui";
import { useTheme } from "../../theme/ThemeContext";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const MORE_REACTIONS = [
  "👍", "👎", "❤️", "🔥", "🎉", "👏", "🙏", "💯", "😂", "🤣", "😊", "😍", "😘", "🥰", "😁", "😎",
  "🤩", "🥳", "😅", "😉", "🙂", "🤔", "🤨", "😐", "🙄", "😴", "😮", "😱", "😳", "🥺", "😢", "😭",
  "😡", "🤬", "😤", "😔", "😞", "😩", "🤯", "😬", "🤗", "🤫", "🤭", "😷", "🤒", "🤮", "👀", "🙌",
  "🤝", "💪", "👌", "✌️", "🤞", "🤙", "👋", "🤦", "🤷", "💔", "💚", "💙", "💛", "💜", "🖤", "✅",
  "❌", "⚠️", "🚨", "⚡", "💡", "🔌", "🌧️", "☀️", "🌙", "⭐", "🏠", "🚗", "⚽", "🍲", "🎂", "🎁",
];

type Colors = { card: string; divider: string; soft: string; text: string; sub: string };
const useColors = (): Colors => {
  const { theme, isDarkMode } = useTheme();
  return {
    card: isDarkMode ? "#1F2622" : "#FFFFFF",
    divider: isDarkMode ? "#2E3732" : theme.divider,
    soft: isDarkMode ? "#2A332E" : "#EAF8F1",
    text: theme.textPrimary,
    sub: theme.textSecondary,
  };
};

/** Press and hold: the emoji bar near the finger, with Reply and Copy under it. */
export const ReactionBar = ({ y, mine, current, onReact, onReply, onCopy, onClose }: {
  y: number; mine: boolean; current?: string;
  onReact: (emoji: string) => void; onReply: () => void; onCopy?: () => void; onClose: () => void;
}) => {
  const c = useColors();
  const [more, setMore] = useState(false);
  const pop = useRef(new Animated.Value(0.6)).current;
  useEffect(() => { Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 7, tension: 120 }).start(); }, []);

  const { height } = Dimensions.get("window");
  const top = Math.min(Math.max(y - 84, 64), height - (more ? 400 : 230));
  const actions = [
    { icon: "corner-up-left" as const, label: "Reply", onPress: onReply },
    ...(onCopy ? [{ icon: "copy" as const, label: "Copy", onPress: onCopy }] : []),
  ];

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} onPress={onClose} accessibilityLabel="Close">
        <Animated.View style={{ position: "absolute", top, left: 14, right: 14, alignItems: mine ? "flex-end" : "flex-start", transform: [{ scale: pop }] }}>
          {/* Taps inside the card must not close it */}
          <Pressable onPress={() => {}} style={{ backgroundColor: c.card, borderRadius: more ? 24 : 30, borderWidth: 1, borderColor: c.divider, padding: 6, elevation: 8, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 5 } }}>
            {more ? (
              <ScrollBox style={{ maxHeight: 290 }} showsVerticalScrollIndicator persistentScrollbar contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", width: 42 * 7 }}>
                {MORE_REACTIONS.map((e) => <EmojiButton key={e} emoji={e} on={current === e} soft={c.soft} onPress={() => onReact(e)} />)}
              </ScrollBox>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                {QUICK_REACTIONS.map((e) => <EmojiButton key={e} emoji={e} on={current === e} soft={c.soft} onPress={() => onReact(e)} />)}
                <TouchableOpacity onPress={() => setMore(true)} accessibilityLabel="More emojis" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.soft, alignItems: "center", justifyContent: "center", marginLeft: 3 }}>
                  <Feather name="plus" size={18} color={c.sub} />
                </TouchableOpacity>
              </View>
            )}
          </Pressable>
          {!more && (
            <View style={{ backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.divider, marginTop: 8, minWidth: 150, overflow: "hidden" }}>
              {actions.map((a, i) => (
                <TouchableOpacity key={a.label} onPress={a.onPress}>
                  <XStack height={46} paddingHorizontal={16} alignItems="center" justifyContent="space-between" borderTopWidth={i ? 1 : 0} borderColor={c.divider}>
                    <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>{a.label}</TText>
                    <Feather name={a.icon} size={16} color={c.sub} />
                  </XStack>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

const EmojiButton = ({ emoji, on, soft, onPress }: { emoji: string; on: boolean; soft: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} accessibilityLabel={`React with ${emoji}`} accessibilityState={{ selected: on }}
    style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: on ? soft : "transparent" }}>
    <Text style={{ fontSize: 26, color: "#000" }}>{emoji}</Text>
  </TouchableOpacity>
);

/** The small badge under a message: up to 3 different emojis and how many people reacted. */
export const ReactionBadge = ({ reactions, mine, onPress }: { reactions?: Record<string, string> | null; mine: boolean; onPress: () => void }) => {
  const c = useColors();
  const all = Object.values(reactions || {});
  if (!all.length) return null;
  const counts = new Map<string, number>();
  all.forEach((e) => counts.set(e, (counts.get(e) || 0) + 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e]) => e);
  return (
    <TouchableOpacity onPress={onPress} accessibilityLabel={`${all.length} reaction${all.length === 1 ? "" : "s"}`} hitSlop={{ top: 4, bottom: 8, left: 8, right: 8 }}
      style={{ alignSelf: mine ? "flex-end" : "flex-start", marginTop: -7, marginBottom: 3, marginHorizontal: 8, flexDirection: "row", alignItems: "center", backgroundColor: c.card, borderWidth: 1, borderColor: c.divider, borderRadius: 13, paddingHorizontal: 7, height: 26 }}>
      <Text style={{ fontSize: 14, color: "#000" }}>{top.join("")}</Text>
      {all.length > 1 && <TText fontFamily="Chirp-Bold" fontSize={11.5} color={c.sub} marginLeft={4}>{all.length}</TText>}
    </TouchableOpacity>
  );
};

/** Who reacted. Tapping my own row takes my reaction back. */
export const ReactionList = ({ reactions, meId, nameOf, onRemoveMine, onClose }: {
  reactions: Record<string, string>; meId: string | null; nameOf: (id: string) => string; onRemoveMine: () => void; onClose: () => void;
}) => {
  const c = useColors();
  const rows = Object.entries(reactions).sort(([a], [b]) => Number(b === meId) - Number(a === meId));
  return (
    <Modal transparent visible animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" }} onPress={onClose} accessibilityLabel="Close">
        <Pressable onPress={() => {}} style={{ backgroundColor: c.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 18, paddingBottom: 34, maxHeight: "60%" }}>
          <TText fontFamily="Chirp-Heavy" fontSize={17} color={c.text} paddingHorizontal={20} marginBottom={8}>{rows.length} reaction{rows.length === 1 ? "" : "s"}</TText>
          <ScrollBox showsVerticalScrollIndicator>
            {rows.map(([id, emoji]) => {
              const isMe = id === meId;
              return (
                <TouchableOpacity key={id} disabled={!isMe} onPress={onRemoveMine}>
                  <XStack alignItems="center" gap={12} paddingHorizontal={20} paddingVertical={9}>
                    <Avatar name={nameOf(id)} userId={id} size={40} />
                    <YStack flex={1}>
                      <TText fontFamily="Chirp-Bold" fontSize={14.5} color={c.text} numberOfLines={1}>{isMe ? "You" : nameOf(id)}</TText>
                      {isMe && <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub}>Tap to remove</TText>}
                    </YStack>
                    <Text style={{ fontSize: 24, color: "#000" }}>{emoji}</Text>
                  </XStack>
                </TouchableOpacity>
              );
            })}
          </ScrollBox>
        </Pressable>
      </Pressable>
    </Modal>
  );
};
