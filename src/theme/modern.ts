// src/theme/modern.ts — the new StromPulse look (DM Sans + green, card-based UI)
// Used by redesigned screens. Install once:  npx expo install @expo-google-fonts/dm-sans expo-font
import {
  useFonts, DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import { useTheme } from "./ThemeContext";

/** Font weights for the new look (the app title keeps "SoraTitle-Bold"). */
export const P = {
  r: "DMSans_400Regular",
  m: "DMSans_500Medium",
  sb: "DMSans_600SemiBold",
  b: "DMSans_700Bold",
};

/** Loads DM Sans once for the whole app. Returns true when text can render in it. */
export const useAppFonts = () => {
  const [loaded, error] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold });
  return loaded || !!error;
};

/** Old name kept so the redesigned screens don't need changing. */
export const usePoppins = useAppFonts;

/**
 * Colours for the new design. Where the reference UI uses charcoal/ash,
 * StromPulse uses green (primary) and a pale green-ash (tint).
 */
export const useModernTokens = () => {
  const { theme, isDarkMode, isStromer } = useTheme() as any;
  return {
    isDarkMode: !!isDarkMode,
    page: isDarkMode ? "#0B0F0D" : isStromer ? theme.pageBg : "#F3F4F5",
    card: isDarkMode ? "#141B17" : "#FFFFFF",
    ink: theme.textPrimary as string,
    sub: isDarkMode ? "#8E9C95" : "#7D8682",
    line: isDarkMode ? "#232D28" : "#ECEEED",
    tint: isDarkMode ? "#1C2A23" : "#E5F1EA",        // replaces the reference's light ash fills
    primary: isDarkMode ? "#1C9A6E" : "#1E6B50",      // replaces the reference's charcoal buttons
    primarySoft: isDarkMode ? "rgba(28,154,110,0.22)" : "rgba(30,107,80,0.08)",
    accent: "#10BE7E",                                // StromPulse green (status / highlights)
    danger: "#EF4444",
    warn: "#F59E0B",
    shadow: isDarkMode
      ? {}
      : { shadowColor: "#1E6B50", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  };
};

export type ModernTokens = ReturnType<typeof useModernTokens>;