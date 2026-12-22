// src/components/reels/ReelComments.tsx — the comments sheet of a Stromreel.
import React, { useEffect, useState } from "react";
import { FlatList, TouchableOpacity, Modal, TextInput, KeyboardAvoidingView, ActivityIndicator, Alert, Dimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, GREEN } from "../../theme/fresh";
import { Avatar } from "../community/ui";
import { compactCount, timeAgo } from "../../utils/communities";
import { Reel, ReelComment, loadReelComments, addReelComment, deleteReelComment, reelErrorMessage, subscribeToReelActivity } from "../../utils/reels";

const ReelComments = ({ reel, me, onClose }: { reel: Reel | null; me: string | null; onClose: () => void }) => {
  const [list, setList] = useState<ReelComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!reel) return;
    setLoading(true); setText("");
    loadReelComments(reel.id).then(setList).catch(() => setList([])).finally(() => setLoading(false));
  }, [reel?.id]);
  // LIVE: other people's comments appear (and disappear) while the sheet is open
  useEffect(() => {
    if (!reel) return;
    return subscribeToReelActivity((a) => {
      if (a.kind !== "comment" || a.reelId !== reel.id) return;
      if (a.on && a.comment) setList((p) => (p.some((c) => c.id === a.comment!.id) ? p : [...p, a.comment as ReelComment]));
      if (!a.on && a.id) setList((p) => p.filter((c) => c.id !== a.id));
    });
  }, [reel?.id]);
  if (!reel) return null;
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      const c = await addReelComment(reel, body);
      setList((p) => [...p, c]);
      setText("");
    } catch (e) {
      Alert.alert("Couldn't comment", reelErrorMessage(e));
    } finally {
      setSending(false);
    }
  };
  const remove = (c: ReelComment) => Alert.alert("Delete comment?", undefined, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => {
      try { await deleteReelComment(reel, c.id); setList((p) => p.filter((x) => x.id !== c.id)); } catch (e) { Alert.alert("Couldn't delete", reelErrorMessage(e)); }
    } },
  ]);
  const H = Dimensions.get("window").height * 0.62;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1 }} />
        <YStack height={H} backgroundColor="#FFFFFF" borderTopLeftRadius={22} borderTopRightRadius={22} paddingBottom={Math.max(insets.bottom, 10)}>
          <XStack alignItems="center" justifyContent="center" paddingVertical={14} borderBottomWidth={1} borderColor="#EEF1F0">
            <TText fontFamily={F.b} fontSize={14.5} color="#0B0F0D">{compactCount(list.length || reel.comment_count)} comments</TText>
            <TouchableOpacity onPress={onClose} style={{ position: "absolute", right: 16 }}><Feather name="x" size={21} color="#0B0F0D" /></TouchableOpacity>
          </XStack>
          {loading ? <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} /> : (
            <FlatList
              data={list}
              keyExtractor={(c) => c.id}
              contentContainerStyle={{ padding: 16, paddingBottom: 10 }}
              ListEmptyComponent={<TText fontFamily={F.r} fontSize={13.5} color="#6B7570" textAlign="center" marginTop={30}>No comments yet. Be the first to say something.</TText>}
              renderItem={({ item: c }) => (
                <TouchableOpacity activeOpacity={0.8} onLongPress={c.user_id === me ? () => remove(c) : undefined}>
                  <XStack gap={10} marginBottom={16}>
                    <Avatar name={c.author_name} userId={c.user_id} size={34} />
                    <YStack flex={1}>
                      <TText fontFamily={F.b} fontSize={12.5} color="#6B7570">{c.author_name} · {timeAgo(c.created_at)}</TText>
                      <TText fontFamily={F.r} fontSize={14.5} color="#0B0F0D" lineHeight={20} marginTop={2}>{c.body}</TText>
                    </YStack>
                  </XStack>
                </TouchableOpacity>
              )}
            />
          )}
          <XStack paddingHorizontal={12} paddingTop={8} gap={8} alignItems="center" borderTopWidth={1} borderColor="#EEF1F0">
            <TextInput value={text} onChangeText={setText} placeholder="Add a comment…" placeholderTextColor="#9AA5A0" maxLength={500} multiline
              style={{ flex: 1, maxHeight: 100, backgroundColor: "#F2F5F4", borderRadius: 20, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontFamily: F.r, fontSize: 14.5, color: "#0B0F0D" }} />
            <TouchableOpacity onPress={send} disabled={sending || !text.trim()}>
              <YStack width={42} height={42} borderRadius={21} backgroundColor={text.trim() ? GREEN : "#CFD8D4"} justifyContent="center" alignItems="center">
                {sending ? <ActivityIndicator color="#FFF" size="small" /> : <Ionicons name="arrow-up" size={21} color="#FFF" />}
              </YStack>
            </TouchableOpacity>
          </XStack>
        </YStack>
      </KeyboardAvoidingView>
    </Modal>
  );
};


export default ReelComments;
