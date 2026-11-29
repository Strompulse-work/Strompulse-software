// src/components/modern.tsx — shared pieces of the new StromPulse look
// (Poppins, white cards on a light page, dark-green primary). Colours/fonts: src/theme/modern.ts
import React from "react";
import { TouchableOpacity, Image, Platform, StatusBar, ScrollView, Animated, Dimensions, ActivityIndicator } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import ThemeModeSelector from "./ThemeModeSelector";
import { P, useModernTokens } from "../theme/modern";

const { width } = Dimensions.get("window");

/** Small grey caps title with a hairline under it ("BILLING DETAILS" style). */
export const SectionLabel = ({ children, right, top = 22 }: { children: string; right?: React.ReactNode; top?: number }) => {
  const T = useModernTokens();
  return (
    <YStack marginTop={top} marginBottom={10}>
      <XStack alignItems="center" justifyContent="space-between">
        <TText fontFamily={P.m} fontSize={11.5} color={T.sub} letterSpacing={0.8}>{children.toUpperCase()}</TText>
        {right}
      </XStack>
      <YStack height={1} backgroundColor={T.line} marginTop={7} />
    </YStack>
  );
};

/** Rounded-square icon on a pale green-ash tile. */
export const IconTile = ({ name, color, bg, size = 36 }: { name: any; color?: string; bg?: string; size?: number }) => {
  const T = useModernTokens();
  return (
    <YStack width={size} height={size} borderRadius={Math.round(size * 0.28)} backgroundColor={bg || T.tint} justifyContent="center" alignItems="center">
      <Feather name={name} size={Math.round(size * 0.46)} color={color || T.primary} />
    </YStack>
  );
};

export const Radio = ({ on }: { on: boolean }) => {
  const T = useModernTokens();
  return (
    <YStack width={20} height={20} borderRadius={10} borderWidth={1.5} borderColor={on ? T.primary : T.sub} justifyContent="center" alignItems="center">
      {on && <YStack width={10} height={10} borderRadius={5} backgroundColor={T.primary} />}
    </YStack>
  );
};

export const PrimaryButton = ({ label, onPress, disabled, loading, icon }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean; icon?: any }) => {
  const T = useModernTokens();
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} disabled={disabled || loading}>
      <XStack height={52} borderRadius={14} backgroundColor={disabled ? T.tint : T.primary} justifyContent="center" alignItems="center" gap={8}>
        {loading ? <ActivityIndicator color="#FFF" /> : (
          <>
            {icon && <Feather name={icon} size={16} color={disabled ? T.sub : "#FFF"} />}
            <TText fontFamily={P.m} fontSize={15} color={disabled ? T.sub : "#FFFFFF"}>{label}</TText>
          </>
        )}
      </XStack>
    </TouchableOpacity>
  );
};

/** White top bar: logo · "Strompulse" (Sora) · menu. */
export const BrandHeader = ({ onMenu }: { onMenu: () => void }) => {
  const T = useModernTokens();
  return (
    <XStack backgroundColor={T.card} paddingHorizontal={20} paddingTop={Platform.OS === "android" ? 18 : 8} paddingBottom={12} alignItems="center" justifyContent="space-between">
      <Image source={require("../../assets/images/strompulselogo.png")} style={{ width: 36, height: 36, resizeMode: "contain" }} />
      <TText style={{ fontFamily: "SoraTitle-Bold", fontSize: 22 }} color={T.ink}>Strompulse</TText>
      <TouchableOpacity onPress={onMenu} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <YStack width={40} height={40} borderRadius={12} backgroundColor={T.page} justifyContent="center" alignItems="center">
          <Feather name="menu" size={20} color={T.ink} />
        </YStack>
      </TouchableOpacity>
    </XStack>
  );
};

/** Side menu in the reference "Profile" style. The screen owns the open/close animation. */
export const ModernSidebar = ({ anim, onClose, navigation, fullName, avatar, onLogout }: {
  anim: Animated.Value; onClose: () => void; navigation: any; fullName: string; avatar: string | null; onLogout: () => void;
}) => {
  const T = useModernTokens();
  const go = (fn: () => void) => { onClose(); fn(); };
  const groups = [
    [
      { icon: "user", label: "Profile", fn: () => navigation.navigate("Profile") },
      { icon: "bookmark", label: "My subscriptions", fn: () => navigation.navigate("MySubscriptionsScreen") },
      { icon: "shield", label: "Privacy and security", fn: () => navigation.navigate("PrivacySecurityScreen") },
    ],
    [
      { icon: "settings", label: "Settings", fn: () => navigation.navigate("SettingsScreen", { currentName: fullName, currentImage: avatar }) },
      { icon: "help-circle", label: "Help center", fn: () => navigation.navigate("HelpSupportScreen") },
      { icon: "info", label: "About Strompulse", fn: () => navigation.navigate("AboutScreen") },
    ],
  ];
  return (
    <YStack position="absolute" top={0} left={0} right={0} bottom={0} zIndex={99999}>
      <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} activeOpacity={1} onPress={onClose} />
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: width * 0.82, backgroundColor: T.page, transform: [{ translateX: anim }] }}>
        <YStack backgroundColor={T.primary} paddingTop={Platform.OS === "android" ? (StatusBar.currentHeight || 24) + 8 : 54} paddingBottom={44} paddingHorizontal={18}>
          <XStack alignItems="center" justifyContent="space-between">
            <TText fontFamily={P.m} fontSize={16} color="#FFF">Menu</TText>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Feather name="x" size={22} color="#FFF" />
            </TouchableOpacity>
          </XStack>
        </YStack>
        <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: -30 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => go(() => navigation.navigate("Profile"))}>
            <YStack backgroundColor={T.card} borderRadius={16} overflow="hidden" {...T.shadow}>
              <XStack alignItems="center" padding={14} gap={12}>
                {avatar ? (
                  <Image source={{ uri: avatar }} style={{ width: 46, height: 46, borderRadius: 23 }} />
                ) : (
                  <YStack width={46} height={46} borderRadius={23} borderWidth={1.5} borderColor={T.ink} justifyContent="center" alignItems="center">
                    <Feather name="user" size={20} color={T.ink} />
                  </YStack>
                )}
                <YStack flex={1}>
                  <TText fontFamily={P.sb} fontSize={15} color={T.ink} numberOfLines={1}>{fullName}</TText>
                  <TText fontFamily={P.r} fontSize={12} color={T.sub}>View profile</TText>
                </YStack>
                <TText fontFamily={P.m} fontSize={13} color={T.primary}>Open</TText>
              </XStack>
            </YStack>
          </TouchableOpacity>

          {groups.map((group, gi) => (
            <YStack key={gi} backgroundColor={T.card} borderRadius={14} paddingHorizontal={14} marginTop={12}>
              {group.map((row, i) => (
                <TouchableOpacity key={row.label} onPress={() => go(row.fn)}>
                  <XStack paddingVertical={13} alignItems="center" gap={14} borderTopWidth={i ? 1 : 0} borderTopColor={T.line}>
                    <Feather name={row.icon as any} size={18} color={T.ink} />
                    <TText flex={1} fontFamily={P.r} fontSize={14} color={T.ink}>{row.label}</TText>
                    <Feather name="chevron-right" size={16} color={T.sub} />
                  </XStack>
                </TouchableOpacity>
              ))}
            </YStack>
          ))}

          <YStack backgroundColor={T.card} borderRadius={14} paddingHorizontal={14} paddingVertical={6} marginTop={12}>
            <ThemeModeSelector />
          </YStack>

          <TouchableOpacity onPress={onLogout} style={{ marginTop: 12 }}>
            <XStack backgroundColor={T.card} borderRadius={14} paddingHorizontal={14} paddingVertical={13} alignItems="center" gap={14}>
              <Feather name="log-out" size={18} color={T.danger} />
              <TText fontFamily={P.r} fontSize={14} color={T.danger}>Sign out</TText>
            </XStack>
          </TouchableOpacity>
        </ScrollView>
      </Animated.View>
    </YStack>
  );
};
