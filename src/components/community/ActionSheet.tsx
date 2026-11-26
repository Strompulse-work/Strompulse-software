// src/components/community/ActionSheet.tsx — bottom menu (Android alerts only fit 3 buttons)
import React from "react";
import { Modal, TouchableOpacity, Platform } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useCColors } from "./ui";

export type SheetOption = { label: string; icon: string; onPress: () => void; destructive?: boolean; hint?: string };
export type SheetConfig = { title?: string; subtitle?: string; options: SheetOption[] } | null;

const ActionSheet = ({ config, onClose }: { config: SheetConfig; onClose: () => void }) => {
  const c = useCColors();
  return (
    <Modal visible={!!config} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} />
      <YStack backgroundColor={c.pageBg} borderTopLeftRadius={26} borderTopRightRadius={26} paddingHorizontal={16} paddingTop={12} paddingBottom={Platform.OS === "ios" ? 34 : 18}>
        <YStack width={40} height={5} borderRadius={3} backgroundColor={c.divider} alignSelf="center" marginBottom={12} />
        {!!config?.title && <TText fontFamily="Chirp-Heavy" fontSize={15} color={c.text} marginLeft={6} numberOfLines={1}>{config.title}</TText>}
        {!!config?.subtitle && <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub} marginLeft={6} marginTop={2} numberOfLines={2}>{config.subtitle}</TText>}
        <YStack backgroundColor={c.cardBg} borderRadius={18} borderWidth={1} borderColor={c.divider} overflow="hidden" marginTop={config?.title ? 12 : 0}>
          {config?.options.map((o, i) => (
            <TouchableOpacity key={o.label} onPress={() => { onClose(); setTimeout(o.onPress, 250); }}>
              <XStack alignItems="center" paddingHorizontal={16} paddingVertical={14} borderTopWidth={i ? 1 : 0} borderColor={c.divider} gap={14}>
                <Feather name={o.icon as any} size={18} color={o.destructive ? "#EF4444" : c.text} />
                <YStack flex={1}>
                  <TText fontFamily="Chirp-Bold" fontSize={14} color={o.destructive ? "#EF4444" : c.text}>{o.label}</TText>
                  {!!o.hint && <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>{o.hint}</TText>}
                </YStack>
              </XStack>
            </TouchableOpacity>
          ))}
        </YStack>
        <TouchableOpacity onPress={onClose} style={{ marginTop: 10 }}>
          <XStack backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider} paddingVertical={14} justifyContent="center">
            <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>Cancel</TText>
          </XStack>
        </TouchableOpacity>
      </YStack>
    </Modal>
  );
};

export default ActionSheet;
