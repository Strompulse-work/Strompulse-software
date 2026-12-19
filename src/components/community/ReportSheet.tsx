// src/components/community/ReportSheet.tsx — report a post, comment or person
import React, { useEffect, useState } from "react";
import { Modal, TouchableOpacity, TextInput, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { ScrollBox } from "../ScrollList";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { REPORT_REASONS, ReportReason, reportContent, communityErrorMessage } from "../../utils/communities";
import { useCColors, GREEN } from "./ui";

export type ReportTarget = { postId?: string; commentId?: string; newsCommentId?: string; userId?: string; label: string } | null;

const ReportSheet = ({ target, onClose }: { target: ReportTarget; onClose: () => void }) => {
  const c = useCColors();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => { if (target) { setReason(null); setDetails(""); } }, [target]);

  const submit = async () => {
    if (!target || !reason) return;
    setSending(true);
    try {
      await reportContent({ postId: target.postId, commentId: target.commentId, newsCommentId: target.newsCommentId, userId: target.userId, reason, details });
      onClose();
      Alert.alert("Thanks for reporting", "Strompulse will review it. Content reported by several members is hidden automatically.");
    } catch (e) {
      Alert.alert("Couldn't send report", communityErrorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={!!target} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} />
        <YStack backgroundColor={c.pageBg} borderTopLeftRadius={26} borderTopRightRadius={26} paddingHorizontal={20} paddingTop={14} paddingBottom={Platform.OS === "ios" ? 34 : 20} maxHeight="85%">
          <YStack width={40} height={5} borderRadius={3} backgroundColor={c.divider} alignSelf="center" marginBottom={14} />
          <XStack justifyContent="space-between" alignItems="center" marginBottom={4}>
            <TText fontFamily="Chirp-Heavy" fontSize={17} color={c.text}>Report {target?.label || ""}</TText>
            <TouchableOpacity onPress={onClose}><Feather name="x" size={21} color={c.text} /></TouchableOpacity>
          </XStack>
          <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginBottom={14}>Why are you reporting this? Your report is anonymous.</TText>
          <ScrollBox keyboardShouldPersistTaps="handled">
            <YStack backgroundColor={c.cardBg} borderRadius={18} borderWidth={1} borderColor={c.divider} overflow="hidden" marginBottom={12}>
              {REPORT_REASONS.map((r, i) => (
                <TouchableOpacity key={r.id} onPress={() => setReason(r.id)}>
                  <XStack alignItems="center" padding={14} borderTopWidth={i ? 1 : 0} borderColor={c.divider}>
                    <TText flex={1} fontFamily="Chirp-Bold" fontSize={13} color={c.text}>{r.label}</TText>
                    <YStack width={20} height={20} borderRadius={10} borderWidth={2} borderColor={reason === r.id ? GREEN : c.divider} justifyContent="center" alignItems="center">
                      {reason === r.id && <YStack width={10} height={10} borderRadius={5} backgroundColor={GREEN} />}
                    </YStack>
                  </XStack>
                </TouchableOpacity>
              ))}
            </YStack>
            <TextInput
              value={details}
              onChangeText={setDetails}
              placeholder="Anything else we should know? (optional)"
              placeholderTextColor={c.sub}
              multiline
              maxLength={500}
              style={{ minHeight: 70, backgroundColor: c.cardBg, borderWidth: 1, borderColor: c.divider, borderRadius: 14, padding: 12, fontFamily: "Chirp-Medium", fontSize: 13, color: c.text, textAlignVertical: "top" }}
            />
          </ScrollBox>
          <TouchableOpacity disabled={!reason || sending} onPress={submit} style={{ marginTop: 14 }}>
            <XStack backgroundColor={reason ? "#EF4444" : c.divider} borderRadius={16} paddingVertical={14} justifyContent="center" alignItems="center" gap={8}>
              {sending ? <ActivityIndicator color="#FFF" /> : <Feather name="flag" size={15} color="#FFF" />}
              <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">Send report</TText>
            </XStack>
          </TouchableOpacity>
        </YStack>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default ReportSheet;
