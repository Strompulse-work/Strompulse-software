// src/components/community/SharePostSheet.tsx — send a post to your chats (1-to-1 or groups), or to other apps
import React, { useEffect, useMemo, useState } from "react";
import { Modal, TouchableOpacity, TextInput, Alert, ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Share } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../GreenGradient";
import { Feather } from "@expo/vector-icons";
import { ChatSummary, listChats, sendPostMessage, SharedPostMeta, avatarColor, chatErrorMessage } from "../../utils/chat";
import { Post, recordShare, shareTextFor } from "../../utils/communities";
import { NewsItem, newsShareText } from "../../utils/news";
import { useCColors, GREEN } from "./ui";

const metaFor = (p: Post): SharedPostMeta => {
  const firstImage = p.media.find((m) => m.type === "image");
  return {
    post_id: p.id,
    title: p.title,
    excerpt: (p.body || "").slice(0, 160),
    image: firstImage?.url || null,
    is_video: p.media.some((m) => m.type === "video"),
    community_name: p.community_name,
    author_name: p.author_name,
    category: p.category,
  };
};

const metaForNews = (n: NewsItem): SharedPostMeta => ({
  post_id: "",
  news_id: n.id,
  title: n.title,
  excerpt: (n.summary || n.body || "").slice(0, 160),
  image: n.images?.[0] || n.image_url || null,
  is_video: false,
  community_name: "Strompulse News · Automated update",
  author_name: "Strompulse News",
  category: n.category,
});

const SharePostSheet = ({ post, news, onClose, navigation }: { post: Post | null; news?: NewsItem | null; onClose: () => void; navigation?: any }) => {
  const item = post || news || null;
  const noun = post ? "Post" : "Update";
  const c = useCColors();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!item) return;
    setSelected([]); setNote(""); setQ(""); setLoading(true);
    listChats().then(({ chats }) => { setChats(chats); setLoading(false); });
  }, [item]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? chats.filter((x) => (x.title || "").toLowerCase().includes(s)) : chats;
  }, [chats, q]);

  const toggle = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 10 ? prev : [...prev, id]));

  const send = async () => {
    if (!item || !selected.length) return;
    setSending(true);
    const meta = post ? metaFor(post) : metaForNews(news!);
    const results = await Promise.allSettled(selected.map((id) => sendPostMessage(id, meta, note)));
    setSending(false);
    const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    if (post && failed.length < results.length) recordShare(post);
    if (failed.length) {
      Alert.alert("Some didn't send", chatErrorMessage(failed[0].reason));
      return;
    }
    const one = selected.length === 1 ? chats.find((x) => x.id === selected[0]) : null;
    onClose();
    if (one && navigation) {
      Alert.alert("Sent", `${noun} sent to ${one.title}.`, [
        { text: "OK" },
        { text: "Open chat", onPress: () => navigation.navigate("ChatScreen", { conversationId: one.id, title: one.title, kind: one.kind, emoji: one.emoji }) },
      ]);
    } else {
      Alert.alert("Sent", `${noun} sent to ${selected.length} chats.`);
    }
  };

  const shareOutside = async () => {
    if (!item) return;
    try {
      const res = await Share.share({ message: post ? shareTextFor(post) : newsShareText(news!) });
      if (post && res.action === Share.sharedAction) recordShare(post);
    } catch {}
  };

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} />
        <YStack backgroundColor={c.pageBg} borderTopLeftRadius={26} borderTopRightRadius={26} paddingTop={14} paddingBottom={Platform.OS === "ios" ? 30 : 16} height="78%">
          <YStack width={40} height={5} borderRadius={3} backgroundColor={c.divider} alignSelf="center" marginBottom={12} />
          <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={20} marginBottom={10}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={c.text}>{post ? "Share post" : "Share update"}</TText>
            <TouchableOpacity onPress={onClose}><Feather name="x" size={21} color={c.text} /></TouchableOpacity>
          </XStack>

          <TouchableOpacity onPress={shareOutside} style={{ marginHorizontal: 20, marginBottom: 12 }}>
            <XStack alignItems="center" backgroundColor={c.cardBg} borderWidth={1} borderColor={c.divider} borderRadius={16} padding={12} gap={12}>
              <YStack width={36} height={36} borderRadius={18} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
                <Feather name="share" size={16} color={GREEN} />
              </YStack>
              <YStack flex={1}>
                <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>Share via other apps</TText>
                <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>WhatsApp, SMS, email…</TText>
              </YStack>
              <Feather name="chevron-right" size={16} color={c.sub} />
            </XStack>
          </TouchableOpacity>

          <TText fontFamily="Chirp-Bold" fontSize={11} color={c.sub} letterSpacing={1.4} marginLeft={24} marginBottom={8}>SEND TO YOUR CHATS</TText>
          <XStack marginHorizontal={20} marginBottom={8} alignItems="center" backgroundColor={c.cardBg} borderWidth={1} borderColor={c.divider} borderRadius={14} paddingHorizontal={12}>
            <Feather name="search" size={15} color={c.sub} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={c.sub}
              style={{ flex: 1, paddingVertical: Platform.OS === "ios" ? 11 : 7, paddingHorizontal: 8, fontFamily: "Chirp-Medium", fontSize: 14, color: c.text }} />
          </XStack>

          {loading ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(x) => x.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 10 }}
              ListEmptyComponent={
                <TText fontFamily="Chirp-Medium" fontSize={13} color={c.sub} textAlign="center" marginTop={24}>
                  {chats.length ? "No chats match your search." : "You have no chats yet. Start one from the chat button on the Communities tab."}
                </TText>
              }
              renderItem={({ item }) => {
                const on = selected.includes(item.id);
                return (
                  <TouchableOpacity onPress={() => toggle(item.id)}>
                    <XStack alignItems="center" paddingVertical={10} gap={12}>
                      {item.kind === "direct" ? (
                        <YStack width={42} height={42} borderRadius={21} backgroundColor={avatarColor(item.title)} justifyContent="center" alignItems="center">
                          <TText fontFamily="Chirp-Heavy" fontSize={16} color="#FFF">{item.title.charAt(0).toUpperCase()}</TText>
                        </YStack>
                      ) : (
                        <YStack width={42} height={42} borderRadius={21} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
                          <TText fontSize={19}>{item.emoji || (item.kind === "community" ? "👥" : "💬")}</TText>
                        </YStack>
                      )}
                      <YStack flex={1}>
                        <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text} numberOfLines={1}>{item.title}</TText>
                        <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>{item.kind === "direct" ? "Chat" : `${item.member_count} members`}</TText>
                      </YStack>
                      <YStack width={24} height={24} borderRadius={12} borderWidth={2} borderColor={on ? GREEN : c.divider} backgroundColor={on ? GREEN : "transparent"} justifyContent="center" alignItems="center">
                        {on && <Feather name="check" size={14} color="#FFF" />}
                      </YStack>
                    </XStack>
                  </TouchableOpacity>
                );
              }}
            />
          )}

          {selected.length > 0 && (
            <XStack paddingHorizontal={16} paddingTop={10} gap={10} alignItems="center" borderTopWidth={1} borderColor={c.divider}>
              <TextInput value={note} onChangeText={setNote} placeholder="Add a message (optional)" placeholderTextColor={c.sub} maxLength={500}
                style={{ flex: 1, backgroundColor: c.cardBg, borderWidth: 1, borderColor: c.divider, borderRadius: 22, paddingHorizontal: 14, paddingVertical: Platform.OS === "ios" ? 11 : 7, fontFamily: "Chirp-Medium", fontSize: 14, color: c.text }} />
              <TouchableOpacity onPress={send} disabled={sending}>
                <GXStack backgroundColor={GREEN} borderRadius={22} paddingHorizontal={16} height={44} alignItems="center" gap={6}>
                  {sending ? <ActivityIndicator color="#FFF" /> : <Feather name="send" size={15} color="#FFF" />}
                  <TText fontFamily="Chirp-Bold" fontSize={13} color="#FFF">Send{selected.length > 1 ? ` (${selected.length})` : ""}</TText>
                </GXStack>
              </TouchableOpacity>
            </XStack>
          )}
        </YStack>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default SharePostSheet;
