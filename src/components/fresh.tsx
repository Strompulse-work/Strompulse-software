// src/components/fresh.tsx — shared pieces of the "Fresh" look (see src/theme/fresh.ts)
import React, { useCallback, useRef, useState } from "react";
import { View, TouchableOpacity, Image, Platform, StatusBar, ScrollView, Animated, Dimensions, ActivityIndicator, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import AuthService from "../services/authService";
import { XStack, YStack, Text as TText } from "tamagui";
import { GradientFill } from "./GreenGradient";
import PulseRings from "./PulseRings";
import { LinearGradient } from "expo-linear-gradient";
import {
  List, X, CaretRight, User, BookmarkSimple, Sparkle, ShieldCheck, GearSix, Question, Info, SignOut, Cpu, ArrowRight, UsersThree,
} from "phosphor-react-native";
import { getMyUserId } from "../utils/chat";
import ThemeModeSelector from "./ThemeModeSelector";
import { F, useFresh } from "../theme/fresh";

const { width } = Dimensions.get("window");

/** Round icon holder. */
export const Bubble = ({ children, size = 44, bg }: { children: React.ReactNode; size?: number; bg?: string }) => {
  const T = useFresh();
  return (
    <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={bg || T.card} justifyContent="center" alignItems="center">
      {children}
    </YStack>
  );
};

/** Logo bubble · "Strompulse" (Sora) · menu bubble. Shown at the top of every tab. */
/** pulseKey: give it a value (e.g. a count of tab visits) and the logo sends out circular waves for 5 s each time it changes. */
export const FreshHeader = ({ onMenu, right, pulseKey }: { onMenu?: () => void; right?: React.ReactNode; pulseKey?: any }) => {
  const T = useFresh();
  // Plain logo · "Strompulse" · hamburger, with a thin line underneath (no circles)
  return (
    <XStack paddingHorizontal={20} paddingTop={Platform.OS === "android" ? 14 : 6} paddingBottom={12} alignItems="center" justifyContent="space-between"
      borderBottomWidth={1} borderBottomColor={T.line} marginBottom={6}>
      <YStack width={48} alignItems="flex-start">
        <View style={{ width: 44, height: 44 }}>
          {pulseKey !== undefined && <PulseRings size={44} color={T.accent} playKey={pulseKey} durationMs={5000} spread={1.9} />}
          <Image source={require("../../assets/images/strompulselogo.png")} style={{ width: 44, height: 44, resizeMode: "contain" }} />
        </View>
      </YStack>
      <TText style={{ fontFamily: "SoraTitle-Bold", fontSize: 27 }} color={T.ink} letterSpacing={-0.3}>Strompulse</TText>
      <YStack width={48} alignItems="flex-end">
        {right || (
          <TouchableOpacity onPress={onMenu} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <List size={27} color={T.ink} weight="bold" />
          </TouchableOpacity>
        )}
      </YStack>
    </XStack>
  );
};

/** Big bold section title with an optional link on the right. */
export const Title = ({ children, right, top = 24, size = 20 }: { children: React.ReactNode; right?: React.ReactNode; top?: number; size?: number }) => {
  const T = useFresh();
  return (
    <XStack alignItems="center" justifyContent="space-between" marginTop={top} marginBottom={12}>
      <TText fontFamily={F.b} fontSize={size} color={T.ink} letterSpacing={-0.3}>{children}</TText>
      {right}
    </XStack>
  );
};

export const SeeAll = ({ label = "See all", onPress }: { label?: string; onPress: () => void }) => {
  const T = useFresh();
  return (
    <TouchableOpacity onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <XStack alignItems="center" gap={4}>
        <TText fontFamily={F.m} fontSize={13} color={T.accentText}>{label}</TText>
        <ArrowRight size={13} color={T.accentText} weight="bold" />
      </XStack>
    </TouchableOpacity>
  );
};

/** Soft gradient card (white → warm cream), like the reference meal cards. */
export const GlowCard = ({ children, radius = 28, padding = 18, colors, style }: { children: React.ReactNode; radius?: number; padding?: number; colors?: string[]; style?: any }) => {
  const T = useFresh();
  return (
    <YStack borderRadius={radius} backgroundColor={T.card} {...T.shadow} style={style}>
      <LinearGradient colors={(colors || [T.card, T.cardEnd]) as any} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={{ borderRadius: radius, padding }}>
        {children}
      </LinearGradient>
    </YStack>
  );
};

/** Big pill button — charcoal by default (green in dark mode). */
export const PillButton = ({ label, onPress, disabled, loading, icon, variant = "primary", height = 56 }: {
  label: string; onPress: () => void; disabled?: boolean; loading?: boolean; icon?: React.ReactNode;
  variant?: "primary" | "green" | "soft" | "danger"; height?: number;
}) => {
  const T = useFresh();
  const bg = disabled ? T.soft : variant === "green" ? T.accent : variant === "soft" ? T.soft : variant === "danger" ? T.danger : T.primary;
  const fg = disabled ? T.sub : variant === "soft" ? T.ink : variant === "primary" ? T.onPrimary : "#FFFFFF";
  // Green buttons (primary / green) use the deep green gradient
  const gradient = !disabled && (variant === "primary" || variant === "green");
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} disabled={disabled || loading}>
      <XStack height={height} borderRadius={height / 2.6} backgroundColor={gradient ? "transparent" : bg} overflow="hidden" justifyContent="center" alignItems="center" gap={8}>
        {gradient && <GradientFill radius={height / 2.6} />}
        {loading ? <ActivityIndicator color={fg} /> : (
          <>
            {icon}
            <TText fontFamily={F.m} fontSize={16} color={fg}>{label}</TText>
          </>
        )}
      </XStack>
    </TouchableOpacity>
  );
};

/** Segmented control: the active option is a green gradient pill. */
export function Segmented<K extends string>({ options, value, onChange }: {
  options: { key: K; label: string; icon?: (active: boolean) => React.ReactNode; disabled?: boolean }[];
  value: K; onChange: (k: K) => void;
}) {
  const T = useFresh();
  return (
    <XStack backgroundColor={T.soft} borderRadius={22} padding={5} gap={4}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <TouchableOpacity key={o.key} style={{ flex: 1 }} disabled={o.disabled} onPress={() => onChange(o.key)} activeOpacity={0.85}>
            <XStack height={42} borderRadius={18} alignItems="center" justifyContent="center" gap={6} overflow="hidden" opacity={o.disabled ? 0.45 : 1}>
              {on && <GradientFill radius={18} />}
              {o.icon?.(on)}
              <TText fontFamily={on ? F.b : F.m} fontSize={13} color={on ? "#FFFFFF" : T.sub} numberOfLines={1}>{o.label}</TText>
            </XStack>
          </TouchableOpacity>
        );
      })}
    </XStack>
  );
}

/** Small filter pill: green gradient when active. */
export const Pill = ({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: (active: boolean) => React.ReactNode }) => {
  const T = useFresh();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
      <XStack height={36} paddingHorizontal={15} borderRadius={18} alignItems="center" gap={6} overflow="hidden"
        backgroundColor={active ? "transparent" : T.card} borderWidth={active ? 0 : 1} borderColor={T.line}>
        {active && <GradientFill radius={18} />}
        {icon?.(active)}
        <TText fontFamily={F.m} fontSize={12.5} color={active ? T.onPrimary : T.ink}>{label}</TText>
      </XStack>
    </TouchableOpacity>
  );
};

export const Radio = ({ on }: { on: boolean }) => {
  const T = useFresh();
  return (
    <YStack width={22} height={22} borderRadius={11} borderWidth={2} borderColor={on ? T.accent : T.line} justifyContent="center" alignItems="center">
      {on && <YStack width={11} height={11} borderRadius={6} backgroundColor={T.accent} />}
    </YStack>
  );
};

/** Three numbers side by side — like "Protein / Carbs / Fat" in the reference. */
export const StatRow = ({ items }: { items: { label: string; value: string; color?: string }[] }) => {
  const T = useFresh();
  return (
    <XStack gap={22}>
      {items.map((s) => (
        <YStack key={s.label}>
          <TText fontFamily={F.r} fontSize={12.5} color={T.sub}>{s.label}</TText>
          <TText fontFamily={F.b} fontSize={15} color={s.color || T.ink} marginTop={2}>{s.value}</TText>
        </YStack>
      ))}
    </XStack>
  );
};

/** Side menu. The screen owns the open/close animation. */
export const FreshSidebar = ({ anim, onClose, navigation, fullName, avatar, onLogout }: {
  anim: Animated.Value; onClose: () => void; navigation: any; fullName: string; avatar: string | null; onLogout?: () => void;
}) => {
  const T = useFresh();
  const go = (fn: () => void) => { onClose(); fn(); };
  const ic = (C: any) => <C size={19} color={T.ink} weight="duotone" />;
  const rows = [
    { icon: ic(Sparkle), label: "Strompulse features", fn: () => navigation.navigate("StrompulseFeaturesScreen") },
    { icon: ic(ShieldCheck), label: "Privacy and security", fn: () => navigation.navigate("PrivacySecurityScreen") },
    { icon: ic(GearSix), label: "Settings", fn: () => navigation.navigate("SettingsScreen", { currentName: fullName, currentImage: avatar }) },
    { icon: ic(Question), label: "Help center", fn: () => navigation.navigate("HelpSupportScreen") },
    { icon: ic(Info), label: "About Strompulse", fn: () => navigation.navigate("AboutScreen") },
  ];
  return (
    <YStack position="absolute" top={0} left={0} right={0} bottom={0} zIndex={99999}>
      <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} activeOpacity={1} onPress={onClose} />
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: width * 0.84, backgroundColor: T.page, borderTopLeftRadius: 30, borderBottomLeftRadius: 30, overflow: "hidden", transform: [{ translateX: anim }] }}>
        <ScrollView showsVerticalScrollIndicator contentContainerStyle={{ paddingHorizontal: 18, paddingTop: Platform.OS === "android" ? (StatusBar.currentHeight || 24) + 12 : 58, paddingBottom: 40 }}>
          <XStack alignItems="center" justifyContent="space-between" marginBottom={18}>
            <TText fontFamily={F.b} fontSize={28} color={T.ink} letterSpacing={-0.5}>Menu</TText>
            <TouchableOpacity onPress={onClose}>
              <YStack width={42} height={42} borderRadius={21} backgroundColor={T.card} justifyContent="center" alignItems="center" {...T.shadow}>
                <X size={18} color={T.ink} weight="bold" />
              </YStack>
            </TouchableOpacity>
          </XStack>

          <GlowCard padding={16} radius={26}>
            <TouchableOpacity activeOpacity={0.85} onPress={() => go(() => navigation.navigate("Profile"))}>
              <XStack alignItems="center" gap={12}>
                {avatar ? (
                  <Image source={{ uri: avatar }} style={{ width: 54, height: 54, borderRadius: 27 }} />
                ) : (
                  <YStack width={54} height={54} borderRadius={27} backgroundColor={T.accentSoft} justifyContent="center" alignItems="center">
                    <TText fontFamily={F.b} fontSize={22} color={T.accentText}>{(fullName || "S").charAt(0).toUpperCase()}</TText>
                  </YStack>
                )}
                <YStack flex={1}>
                  <TText fontFamily={F.b} fontSize={17} color={T.ink} numberOfLines={1}>{fullName}</TText>
                  <TText fontFamily={F.r} fontSize={13} color={T.sub}>View profile</TText>
                </YStack>
                <CaretRight size={18} color={T.sub} weight="bold" />
              </XStack>
            </TouchableOpacity>
            {/* My community profile: my posts, reposts, followers and numbers */}
            <TouchableOpacity activeOpacity={0.85} onPress={() => go(async () => {
              const id = await getMyUserId();
              if (id) navigation.navigate("UserProfileScreen", { userId: id, name: fullName });
            })}>
              <XStack alignItems="center" gap={12} marginTop={12} paddingTop={12} borderTopWidth={1} borderTopColor={T.line}>
                <YStack width={54} alignItems="center">
                  <YStack width={38} height={38} borderRadius={19} backgroundColor={T.soft} justifyContent="center" alignItems="center">
                    <UsersThree size={19} color={T.ink} weight="duotone" />
                  </YStack>
                </YStack>
                <TText flex={1} fontFamily={F.m} fontSize={14.5} color={T.ink}>View community profile</TText>
                <CaretRight size={18} color={T.sub} weight="bold" />
              </XStack>
            </TouchableOpacity>
          </GlowCard>

          <YStack backgroundColor={T.card} borderRadius={24} paddingHorizontal={14} marginTop={14} {...T.shadow}>
            {rows.map((row, i) => (
              <TouchableOpacity key={row.label} onPress={() => go(row.fn)}>
                <XStack paddingVertical={13} alignItems="center" gap={12} borderTopWidth={i ? 1 : 0} borderTopColor={T.line}>
                  <YStack width={38} height={38} borderRadius={19} backgroundColor={T.soft} justifyContent="center" alignItems="center">{row.icon}</YStack>
                  <TText flex={1} fontFamily={F.m} fontSize={14.5} color={T.ink}>{row.label}</TText>
                  <CaretRight size={16} color={T.sub} weight="bold" />
                </XStack>
              </TouchableOpacity>
            ))}
          </YStack>

          <YStack backgroundColor={T.card} borderRadius={24} paddingHorizontal={14} paddingVertical={6} marginTop={14} {...T.shadow}>
            <ThemeModeSelector />
          </YStack>

          {/* Sign out lives on the Profile screen only, so nobody signs out by mistake */}
        </ScrollView>
      </Animated.View>
    </YStack>
  );
};

const GREEN_LIGHT = "#3FE0AA";

/**
 * Side menu wiring for any tab: loads my name/photo, animates the menu and handles sign out.
 *   const menu = useFreshMenu(navigation);
 *   <FreshHeader onMenu={menu.open} /> … {menu.element}
 */
export const useFreshMenu = (navigation: any) => {
  const [visible, setVisible] = useState(false);
  const anim = useRef(new Animated.Value(width)).current;
  const [name, setName] = useState("Stromer");
  const [avatar, setAvatar] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    (async () => {
      try {
        const session: any = await AuthService.getCurrentSession();
        const u = session?.user;
        const savedName = await AsyncStorage.getItem("global_name");
        const savedAvatar = await AsyncStorage.getItem("global_avatar");
        setName(savedName || u?.full_name || u?.user_metadata?.full_name || "Stromer");
        setAvatar(savedAvatar || u?.avatar_url || u?.user_metadata?.avatar_url || null);
      } catch {}
    })();
  }, []));

  const open = () => {
    setVisible(true);
    Animated.timing(anim, { toValue: 0, duration: 300, useNativeDriver: true }).start();
  };
  const close = () => {
    Animated.timing(anim, { toValue: width, duration: 250, useNativeDriver: true }).start(() => setVisible(false));
  };
  const logout = () => {
    close();
    Alert.alert("Log Out", "Are you sure you want to log out of your account?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: async () => { try { await AuthService.logout(); } catch {} } },
    ], { cancelable: true });
  };

  const element = visible ? (
    <FreshSidebar anim={anim} onClose={close} navigation={navigation} fullName={name} avatar={avatar} onLogout={logout} />
  ) : null;
  return { open, close, element, name, avatar };
};
