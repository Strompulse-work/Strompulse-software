// src/components/community/ui.tsx — small shared pieces for the Communities screens
import React from "react";
import { TouchableOpacity, Platform } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import Svg, { Path, Rect, Circle } from "react-native-svg";
import { useTheme } from "../../theme/ThemeContext";
import { avatarColor } from "../../utils/chat";
import { categoryMeta, initialsOf, PostCategory, tagMeta, PostTag, CommunityTier, TIER_ICON } from "../../utils/communities";

export const GREEN = "#00C48A";

/** Colours used across the Communities screens (Light / Dark / Stromer). */
export const useCColors = () => {
  const { theme, isDarkMode } = useTheme();
  return {
    theme,
    isDarkMode,
    pageBg: isDarkMode ? "#0B0F0D" : theme.pageBg,
    cardBg: isDarkMode ? "#121A16" : "#FFFFFF",
    divider: isDarkMode ? "#2D3B34" : theme.divider,
    soft: isDarkMode ? "#1A221E" : theme.soft,
    softAlt: isDarkMode ? "#1A221E" : theme.softAlt,
    greenSoft: isDarkMode ? "rgba(0,196,138,0.12)" : "#ECFDF5",
    text: theme.textPrimary as string,
    sub: theme.textSecondary as string,
  };
};

export const Avatar = ({ name, size = 36 }: { name: string; size?: number }) => (
  <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={avatarColor(name || "?")} justifyContent="center" alignItems="center">
    <TText fontFamily="Chirp-Heavy" fontSize={Math.round(size * 0.38)} color="#FFF">{initialsOf(name)}</TText>
  </YStack>
);

export const CommunityIcon = ({ tier, size = 44 }: { tier?: CommunityTier; size?: number }) => {
  const c = useCColors();
  return (
    <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
      <Feather name={tier === "place" || tier === "street" ? (TIER_ICON[tier] as any) : "users"} size={Math.round(size * 0.42)} color={GREEN} />
    </YStack>
  );
};

export const CategoryPill = ({ category, small }: { category: PostCategory; small?: boolean }) => {
  const { isDarkMode } = useCColors();
  const m = categoryMeta(category);
  return (
    <XStack alignItems="center" gap={4} backgroundColor={isDarkMode ? m.bgDark : m.bgLight} paddingHorizontal={small ? 7 : 9} paddingVertical={small ? 3 : 4} borderRadius={10}>
      <Feather name={m.icon as any} size={small ? 10 : 11} color={m.color} />
      <TText fontFamily="Chirp-Bold" fontSize={small ? 10 : 11} color={m.color}>{m.label}</TText>
    </XStack>
  );
};

export const TagPill = ({ tag }: { tag: PostTag }) => {
  const c = useCColors();
  if (tag === "update") return null;
  const m = tagMeta(tag);
  const alert = tag === "alert";
  return (
    <XStack alignItems="center" gap={4} backgroundColor={alert ? "#EF4444" : c.soft} paddingHorizontal={7} paddingVertical={3} borderRadius={10}>
      <Feather name={m.icon as any} size={10} color={alert ? "#FFF" : c.sub} />
      <TText fontFamily="Chirp-Bold" fontSize={10} color={alert ? "#FFF" : c.sub}>{m.label}</TText>
    </XStack>
  );
};

export const Chip = ({ label, active, onPress, icon, color }: { label: string; active: boolean; onPress: () => void; icon?: string; color?: string }) => {
  const c = useCColors();
  const tint = color || GREEN;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
      <XStack
        alignItems="center" gap={6} paddingHorizontal={14} paddingVertical={8} borderRadius={20}
        backgroundColor={active ? tint : c.cardBg} borderWidth={1} borderColor={active ? tint : c.divider}
      >
        {icon && <Feather name={icon as any} size={13} color={active ? "#FFF" : tint} />}
        <TText fontFamily="Chirp-Bold" fontSize={12} color={active ? "#FFF" : c.text}>{label}</TText>
      </XStack>
    </TouchableOpacity>
  );
};

export const IconButton = ({ icon, onPress, badge, size = 42 }: { icon: string; onPress: () => void; badge?: number; size?: number }) => {
  const c = useCColors();
  return (
    <TouchableOpacity onPress={onPress} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
      <YStack width={size} height={size} borderRadius={size / 2} backgroundColor={c.cardBg} borderWidth={1} borderColor={c.divider} justifyContent="center" alignItems="center">
        <Feather name={icon as any} size={Math.round(size * 0.45)} color={c.text} />
        {!!badge && badge > 0 && (
          <YStack position="absolute" top={-4} right={-4} minWidth={20} height={20} borderRadius={10} backgroundColor="#EF4444"
            justifyContent="center" alignItems="center" paddingHorizontal={4} borderWidth={2} borderColor={c.pageBg}>
            <TText fontFamily="Chirp-Heavy" fontSize={9} color="#FFF">{badge > 99 ? "99+" : badge}</TText>
          </YStack>
        )}
      </YStack>
    </TouchableOpacity>
  );
};

/** Round "+" button that floats above the tab bar (like X). */
export const ComposeFab = ({ onPress, aboveTabBar = true }: { onPress: () => void; aboveTabBar?: boolean }) => {
  const c = useCColors();
  const bottom = aboveTabBar ? (Platform.OS === "ios" ? 36 : 24) + 72 + 16 : Platform.OS === "ios" ? 34 : 22;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={{ position: "absolute", right: 20, bottom, zIndex: 20 }}>
      <YStack width={58} height={58} borderRadius={29} backgroundColor={GREEN} justifyContent="center" alignItems="center"
        borderWidth={2} borderColor={c.isDarkMode ? "#0B0F0D" : "#FFFFFF"}
        shadowColor="#000" shadowOpacity={0.25} shadowRadius={10} shadowOffset={{ width: 0, height: 5 }} elevation={10}>
        <Feather name="plus" size={28} color="#FFF" />
      </YStack>
    </TouchableOpacity>
  );
};

/** Soft city skyline drawn behind the Communities header. */
export const Skyline = ({ height = 70 }: { height?: number }) => {
  const { isDarkMode } = useCColors();
  const fill = isDarkMode ? "rgba(0,196,138,0.10)" : "rgba(0,196,138,0.16)";
  const hills = isDarkMode ? "rgba(0,196,138,0.06)" : "rgba(0,196,138,0.09)";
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
      {/* tower */}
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
      <YStack width={64} height={64} borderRadius={32} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center" marginBottom={12}>
        <Feather name={icon as any} size={26} color={GREEN} />
      </YStack>
      <TText fontFamily="Chirp-Heavy" fontSize={16} color={c.text} textAlign="center" marginBottom={4}>{title}</TText>
      <TText fontFamily="Chirp-Medium" fontSize={13} color={c.sub} textAlign="center" lineHeight={19}>{body}</TText>
      {action && onAction && (
        <TouchableOpacity onPress={onAction} style={{ marginTop: 16 }}>
          <XStack backgroundColor={GREEN} paddingHorizontal={20} paddingVertical={11} borderRadius={14}>
            <TText fontFamily="Chirp-Bold" fontSize={13} color="#FFF">{action}</TText>
          </XStack>
        </TouchableOpacity>
      )}
    </YStack>
  );
};
