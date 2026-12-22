// src/components/community/ui.tsx — small shared pieces for the Communities screens ("Fresh" look)
import React from "react";
import { TouchableOpacity, Platform } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack, GradientFill } from "../GreenGradient";
import { Feather } from "@expo/vector-icons";
import Svg, { Path, Rect, Circle } from "react-native-svg";
import {
  UsersThree, Storefront, Signpost, Lightning, ShieldCheck, Heartbeat, Info, Question, Warning, Lightbulb,
  BookmarkSimple, ChatCircleDots, Plus, Stack, Globe, FileText, PencilSimpleLine, WifiSlash, MapPin, FileX, ProhibitInset,
} from "phosphor-react-native";
import { useTheme } from "../../theme/ThemeContext";
import { F, useFresh } from "../../theme/fresh";
import { avatarColor } from "../../utils/chat";
import { Image } from "react-native";
import { useProfilePhoto } from "../../utils/profilePhoto";
import { categoryMeta, initialsOf, PostCategory, tagMeta, PostTag, CommunityTier } from "../../utils/communities";

export const GREEN = "#10BE7E";

// Feather names used by the screens → modern Phosphor icons (anything not listed falls back to Feather)
const PHOSPHOR: Record<string, any> = {
  users: UsersThree, zap: Lightning, shield: ShieldCheck, heart: Heartbeat, info: Info, "help-circle": Question,
  "alert-triangle": Warning, "check-circle": Lightbulb, bookmark: BookmarkSimple, "message-circle": ChatCircleDots,
  plus: Plus, layers: Stack, globe: Globe, "file-text": FileText, "edit-3": PencilSimpleLine, "wifi-off": WifiSlash,
  "map-pin": MapPin, "file-minus": FileX, slash: ProhibitInset,
};

/** Draws a Feather-named icon with the matching Phosphor icon. */
export const Ico = ({ name, size = 18, color, weight = "fill" }: { name: string; size?: number; color: string; weight?: any }) => {
  const C = PHOSPHOR[name];
  return C ? <C size={size} color={color} weight={weight} /> : <Feather name={name as any} size={size} color={color} />;
};

/** Colours used across the Communities screens (from src/theme/fresh.ts). */
export const useCColors = () => {
  const { theme } = useTheme();
  const T = useFresh();
  return {
    theme,
    isDarkMode: T.dark,
    pageBg: T.page,
    cardBg: T.card,
    divider: T.line,
    soft: T.soft,
    softAlt: T.page,
    greenSoft: T.accentSoft,
    accentText: T.accentText,
    primary: T.primary,
    onPrimary: T.onPrimary,
    shadow: T.shadow,
    text: T.ink,
    sub: T.sub,
  };
};

/** The person's profile photo when they've set one, otherwise their initials on a colour. */
export const Avatar = ({ name, size = 36, userId }: { name: string; size?: number; userId?: string | null }) => {
  const photo = useProfilePhoto(userId);
  const c = useCColors();
  if (photo) {
    // Plain grey behind the photo while it loads, so it never flashes a coloured circle
    return <Image source={{ uri: photo, cache: "force-cache" }} fadeDuration={0} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.soft }} />;
  }
  return (
    <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={avatarColor(name || "?")} justifyContent="center" alignItems="center">
      <TText fontFamily={F.b} fontSize={Math.round(size * 0.38)} color="#FFF">{initialsOf(name)}</TText>
    </YStack>
  );
};

/** Profile photo (or initials) with a small Strompulse logo stuck to its bottom-right corner. */
export const BadgedAvatar = ({ name, userId, size = 42 }: { name: string; userId?: string | null; size?: number }) => {
  const badge = Math.round(size * 0.42);
  return (
    <YStack width={size} height={size}>
      <Avatar name={name} userId={userId} size={size} />
      <YStack position="absolute" right={-3} bottom={-3} width={badge} height={badge} borderRadius={badge / 2}
        backgroundColor="#FFFFFF" justifyContent="center" alignItems="center" borderWidth={1.5} borderColor="#FFFFFF"
        shadowColor="#000" shadowOpacity={0.15} shadowRadius={2} shadowOffset={{ width: 0, height: 1 }} elevation={2}>
        <Image source={require("../../../assets/images/strompulselogo.png")} style={{ width: badge - 5, height: badge - 5, resizeMode: "contain" }} />
      </YStack>
    </YStack>
  );
};

export const CommunityIcon = ({ tier, size = 44 }: { tier?: CommunityTier; size?: number }) => {
  const c = useCColors();
  const C = tier === "place" ? Storefront : tier === "street" ? Signpost : UsersThree;
  return (
    <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
      <C size={Math.round(size * 0.48)} color={c.accentText} weight="fill" />
    </YStack>
  );
};

export const CategoryPill = ({ category, small }: { category: PostCategory; small?: boolean }) => {
  const { isDarkMode } = useCColors();
  const m = categoryMeta(category);
  return (
    <XStack alignItems="center" gap={4} backgroundColor={isDarkMode ? m.bgDark : m.bgLight} paddingHorizontal={small ? 8 : 10} height={small ? 24 : 28} borderRadius={14}>
      <Ico name={m.icon} size={small ? 12 : 13} color={m.color} />
      <TText fontFamily={F.m} fontSize={small ? 11 : 12} color={m.color}>{m.label}</TText>
    </XStack>
  );
};

export const TagPill = ({ tag }: { tag: PostTag }) => {
  const c = useCColors();
  if (tag === "update") return null;
  const m = tagMeta(tag);
  const alert = tag === "alert";
  return (
    <XStack alignItems="center" gap={4} backgroundColor={alert ? "#EF4444" : c.soft} paddingHorizontal={9} height={24} borderRadius={12}>
      <Ico name={m.icon} size={12} color={alert ? "#FFF" : c.text} />
      <TText fontFamily={F.m} fontSize={11} color={alert ? "#FFF" : c.text}>{m.label}</TText>
    </XStack>
  );
};

/** Filter pill — charcoal when active (green in dark mode). */
export const Chip = ({ label, active, onPress, icon, color }: { label: string; active: boolean; onPress: () => void; icon?: string; color?: string }) => {
  const c = useCColors();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
      <XStack
        alignItems="center" gap={6} paddingHorizontal={15} height={38} borderRadius={19}
        backgroundColor={active ? c.primary : c.cardBg} borderWidth={active ? 0 : 1} borderColor={c.divider}
      >{(active) && <GradientFill radius={19} />}
        {icon && <Ico name={icon} size={15} color={active ? c.onPrimary : color || c.text} />}
        <TText fontFamily={F.m} fontSize={13} color={active ? c.onPrimary : c.text}>{label}</TText>
      </XStack>
    </TouchableOpacity>
  );
};

export const IconButton = ({ icon, onPress, badge, size = 46 }: { icon: string; onPress: () => void; badge?: number; size?: number }) => {
  const c = useCColors();
  return (
    <TouchableOpacity onPress={onPress} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
      <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={c.cardBg} justifyContent="center" alignItems="center" {...c.shadow}>
        <Ico name={icon} size={Math.round(size * 0.46)} color={c.text} weight="bold" />
        {!!badge && badge > 0 && (
          <YStack position="absolute" top={-3} right={-3} minWidth={20} height={20} borderRadius={10} backgroundColor="#EF4444"
            justifyContent="center" alignItems="center" paddingHorizontal={4} borderWidth={2} borderColor={c.pageBg}>
            <TText fontFamily={F.b} fontSize={9.5} color="#FFF">{badge > 99 ? "99+" : badge}</TText>
          </YStack>
        )}
      </YStack>
    </TouchableOpacity>
  );
};

/** Round green "+" button that floats above the tab bar. */
export const ComposeFab = ({ onPress, aboveTabBar = true }: { onPress: () => void; aboveTabBar?: boolean }) => {
  const bottom = aboveTabBar ? (Platform.OS === "ios" ? 36 : 24) + 72 + 16 : Platform.OS === "ios" ? 34 : 22;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={{ position: "absolute", right: 20, bottom, zIndex: 20 }}>
      <GYStack width={62} height={62} borderRadius={31} backgroundColor={GREEN} justifyContent="center" alignItems="center"
        shadowColor={GREEN} shadowOpacity={0.4} shadowRadius={14} shadowOffset={{ width: 0, height: 6 }} elevation={10}>
        <Plus size={28} color="#FFF" weight="bold" />
      </GYStack>
    </TouchableOpacity>
  );
};

/** Soft city skyline (kept for screens that still use it). */
export const Skyline = ({ height = 70 }: { height?: number }) => {
  const { isDarkMode } = useCColors();
  const fill = isDarkMode ? "rgba(16,190,126,0.10)" : "rgba(16,190,126,0.16)";
  const hills = isDarkMode ? "rgba(16,190,126,0.06)" : "rgba(16,190,126,0.09)";
  const blocks = [
    [196, 40], [208, 28], [218, 46], [232, 34], [244, 52], [258, 30], [272, 44], [300, 26], [312, 38],
    [324, 50], [338, 32], [350, 42], [364, 28], [376, 36],
  ];
  return (
    <Svg width="100%" height={height} viewBox="0 0 400 80" preserveAspectRatio="xMaxYMax slice">
      <Path d="M0 60 C60 40 120 70 180 52 C240 36 300 64 400 46 L400 80 L0 80 Z" fill={hills} />
      {blocks.map(([x, h], i) => (
        <Rect key={i} x={x} y={80 - h} width={11} height={h} rx={1.5} fill={fill} />
      ))}
      <Rect x={287} y={18} width={4} height={62} fill={fill} />
      <Circle cx={289} cy={26} r={6} fill={fill} />
      <Rect x={288} y={6} width={2} height={14} fill={fill} />
    </Svg>
  );
};

export const EmptyState = ({ icon, title, body, action, onAction }: { icon: string; title: string; body: string; action?: string; onAction?: () => void }) => {
  const c = useCColors();
  return (
    <YStack alignItems="center" paddingVertical={36} paddingHorizontal={30}>
      <YStack width={72} height={72} borderRadius={36} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center" marginBottom={14}>
        <Ico name={icon} size={30} color={c.accentText} weight="duotone" />
      </YStack>
      <TText fontFamily={F.b} fontSize={19} color={c.text} textAlign="center" marginBottom={4} letterSpacing={-0.3}>{title}</TText>
      <TText fontFamily={F.r} fontSize={14} color={c.sub} textAlign="center" lineHeight={20}>{body}</TText>
      {action && onAction && (
        <TouchableOpacity onPress={onAction} style={{ marginTop: 18 }}>
          <GXStack backgroundColor={c.primary} paddingHorizontal={24} height={50} alignItems="center" borderRadius={20}>
            <TText fontFamily={F.m} fontSize={15} color={c.onPrimary}>{action}</TText>
          </GXStack>
        </TouchableOpacity>
      )}
    </YStack>
  );
};
