// src/components/ThemeModeSelector.tsx
// Light · Dark · Stromer picker, used in the sidebars and on the Profile screen.
import React from "react";
import { TouchableOpacity } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useTheme, ThemeMode } from "../theme/ThemeContext";

const OPTIONS: { mode: ThemeMode; label: string; icon: any }[] = [
  { mode: "light", label: "Light", icon: "sun" },
  { mode: "dark", label: "Dark", icon: "moon" },
  { mode: "stromer", label: "Stromer", icon: "zap" },
];

export const ThemeModeSelector = ({ showLabel = true }: { showLabel?: boolean }) => {
  const { theme, themeMode, setThemeMode, isDarkMode } = useTheme();

  return (
    <YStack paddingVertical={10}>
      {showLabel && (
        <XStack alignItems="center" gap={16} marginBottom={12}>
          <Feather name="droplet" size={20} color={theme.textPrimary} />
          <TText fontFamily="Chirp-Bold" fontSize={15} color={theme.textPrimary}>Appearance</TText>
        </XStack>
      )}
      <XStack backgroundColor={isDarkMode ? "#0B0F0D" : theme.soft} borderRadius={16} padding={4} gap={4}>
        {OPTIONS.map((o) => {
          const active = themeMode === o.mode;
          const activeBg = o.mode === "stromer" ? "#00C48A" : o.mode === "dark" ? "#1A221E" : "#FFFFFF";
          const activeFg = o.mode === "stromer" || o.mode === "dark" ? "#FFFFFF" : "#0F172A";
          return (
            <TouchableOpacity key={o.mode} style={{ flex: 1 }} activeOpacity={0.85} onPress={() => setThemeMode(o.mode)}>
              <XStack
                paddingVertical={9}
                borderRadius={12}
                justifyContent="center"
                alignItems="center"
                gap={5}
                backgroundColor={active ? activeBg : "transparent"}
                borderWidth={active && o.mode === "light" ? 1 : 0}
                borderColor={theme.divider}
              >
                <Feather name={o.icon} size={13} color={active ? activeFg : theme.textSecondary} />
                <TText fontFamily={active ? "Chirp-Heavy" : "Chirp-Bold"} fontSize={12} color={active ? activeFg : theme.textSecondary}>{o.label}</TText>
              </XStack>
            </TouchableOpacity>
          );
        })}
      </XStack>
    </YStack>
  );
};

export default ThemeModeSelector;