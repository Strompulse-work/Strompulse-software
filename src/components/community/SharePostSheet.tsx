// src/components/community/SharePostSheet.tsx — share a post like TikTok: tap people's profile pictures
// in the row to tick them, then Send. Underneath: WhatsApp, SMS, Copy link, More (other apps).
import React, { useEffect, useMemo, useState } from "react";
import { Modal, TouchableOpacity, TextInput, Alert, ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Share, Linking, ScrollView } from "react-native";
import * as Clipboard from "expo-clipboard";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../GreenGradient";
import { Feather } from "@expo/vector-icons";
import { ChatSummary, listChats, sendPostMessage, SharedPostMeta, avatarColor, chatErrorMessage } from "../../utils/chat";
import { Post, recordShare, shareTextFor } from "../../utils/communities";
import { NewsItem, newsShareText } from "../../utils/news";
import { useCColors, GREEN, Avatar } from "./ui";

// Web link for a post / news story (opens Strompulse, or the download page)
const linkFor = (post: Post | null, news?: NewsItem | null) =>
  post ? `https://strompulse.com/post/${post.id}` : news?.source_url || "https://strompulse.com";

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

  const shareText = () => (post ? `${shareTextFor(post)}\n${linkFor(post)}` : newsShareText(news!));
  const whatsapp = () => {
    if (!item) return;
    Linking.openURL(`whatsapp://send?text=${encodeURIComponent(shareText())}`)
      .then(() => { if (post) recordShare(post); })
      .catch(() => Alert.alert("WhatsApp not found", "Install WhatsApp or use More."));
  };
  const sms = () => {
    if (!item) return;
    Linking.openURL(`sms:${Platform.OS === "ios" ? "&" : "?"}body=${encodeURIComponent(shareText())}`).catch(() => {});
  };
  const copyLink = async () => {
    if (!item) return;
    await Clipboard.setStringAsync(linkFor(post, news));
    Alert.alert("Link copied", "Paste it anywhere to share.");
  };

  const Person = ({ chat }: { chat: ChatSummary }) => {
    const on = selected.includes(chat.id);
    return (
      <TouchableOpacity onPress={() => toggle(chat.id)} activeOpacity={0.8} style={{ width: 74, alignItems: "center" }}>
        <YStack width={62} height={62} borderRadius={31} borderWidth={2.5} borderColor={on ? GREEN : "transparent"} justifyContent="center" alignItems="center">
          {chat.kind === "direct" ? (
            <Avatar name={chat.title || "?"} userId={chat.other_user_id} size={54} />
          ) : (
            <YStack width={54} height={54} borderRadius={27} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
              <TText fontSize={24}>{chat.emoji || (chat.kind === "community" ? "👥" : "💬")}</TText>
            </YStack>
          )}
          {on && (
            <YStack position="absolute" bottom={-2} right={-2} width={22} height={22} borderRadius={11} backgroundColor={GREEN} borderWidth={2} borderColor={c.pageBg} justifyContent="center" alignItems="center">
              <Feather name="check" size={12} color="#FFF" />
            </YStack>
          )}
        </YStack>
        <TText fontFamily={on ? "Chirp-Bold" : "Chirp-Medium"} fontSize={11.5} color={c.text} numberOfLines={1} marginTop={5} textAlign="center">
          {(chat.title || "").split(" ")[0]}
        </TText>
      </TouchableOpacity>
    );
  };

  const AppButton = ({ icon, label, color, onPress }: { icon: any; label: string; color: string; onPress: () => void }) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={{ width: 74, alignItems: "center" }}>
      <YStack width={52} height={52} borderRadius={26} backgroundColor={color} justifyContent="center" alignItems="center">
        <Feather name={icon} size={22} color="#FFF" />
      </YStack>
      <TText fontFamily="Chirp-Medium" fontSize={11.5} color={c.text} marginTop={5}>{label}</TText>
    </TouchableOpacity>
  );

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} />
        <YStack backgroundColor={c.pageBg} borderTopLeftRadius={26} borderTopRightRadius={26} paddingTop={14} paddingBottom={Platform.OS === "ios" ? 30 : 16}>
          <YStack width={40} height={5} borderRadius={3} backgroundColor={c.divider} alignSelf="center" marginBottom={12} />
          <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={20} marginBottom={10}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={c.text}>Send to</TText>
            <TouchableOpacity onPress={onClose}><Feather name="x" size={21} color={c.text} /></TouchableOpacity>
          </XStack>

          <XStack marginHorizontal={20} marginBottom={10} alignItems="center" backgroundColor={c.cardBg} borderWidth={1} borderColor={c.divider} borderRadius={14} paddingHorizontal={12}>
            <Feather name="search" size={15} color={c.sub} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={c.sub}
              style={{ flex: 1, paddingVertical: Platform.OS === "ios" ? 10 : 6, paddingHorizontal: 8, fontFamily: "Chirp-Medium", fontSize: 14, color: c.text }} />
          </XStack>

          {/* People & groups — profile pictures in a row; tap to tick */}
          {loading ? (
            <ActivityIndicator color={GREEN} style={{ marginVertical: 30 }} />
          ) : (
            <FlatList
              horizontal
              data={filtered}
              keyExtractor={(x) => x.id}
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}
              ListEmptyComponent={
                <TText fontFamily="Chirp-Medium" fontSize={13} color={c.sub} marginVertical={24} marginLeft={8}>
                  {chats.length ? "No one matches your search." : "No chats yet — start one from Chats."}
                </TText>
              }
              renderItem={({ item }) => <Person chat={item} />}
            />
          )}

          {selected.length > 0 && (
            <XStack paddingHorizontal={16} paddingTop={12} gap={10} alignItems="center">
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

          {/* Other apps */}
          <YStack height={1} backgroundColor={c.divider} marginHorizontal={20} marginTop={14} marginBottom={12} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
            <AppButton icon="message-circle" label="WhatsApp" color="#25D366" onPress={whatsapp} />
            <AppButton icon="message-square" label="SMS" color="#3B82F6" onPress={sms} />
            <AppButton icon="link" label="Copy link" color="#64748B" onPress={copyLink} />
            <AppButton icon="share-2" label="More" color={GREEN} onPress={shareOutside} />
          </ScrollView>
        </YStack>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default SharePostSheet;
