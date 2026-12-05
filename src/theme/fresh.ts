// src/theme/fresh.ts — StromPulse "Fresh" look: warm cream background, big bold DM Sans type,
// soft rounded cards, green pill buttons and StromPulse green as the accent.
//
// Install once:
//   npx expo install @expo-google-fonts/dm-sans expo-font expo-linear-gradient
//   npm install phosphor-react-native@2
import {
  useFonts, DMSans_400Regular, DMSans_500Medium, DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import { useTheme } from "./ThemeContext";

/** DM Sans weights. The "Strompulse" app title keeps "SoraTitle-Bold". */
export const F = {
  r: "DMSans_400Regular",
  m: "DMSans_500Medium",
  b: "DMSans_700Bold",
};

/** Loads DM Sans once. Returns true when text can render in it. */
export const useFreshFonts = () => {
  const [loaded, error] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_700Bold });
  return loaded || !!error;
};

export const GREEN = "#10BE7E";

/** Colours for Light / Dark / Stromer. */
export const useFresh = () => {
  const { theme, isDarkMode, isStromer } = useTheme() as any;
  const dark = !!isDarkMode;
  return {
    dark,
    page: dark ? "#0E110F" : isStromer ? theme.pageBg : "#F1F0EB",
    card: dark ? "#171C19" : "#FFFFFF",
    cardEnd: dark ? "#131815" : "#F8F6F0",          // gradient end for hero cards
    ink: dark ? "#F1F4F2" : "#1A1C1B",
    sub: dark ? "#8F9A94" : "#8B8984",
    line: dark ? "#252C28" : "#E8E5DE",
    soft: dark ? "#1F2622" : "#E8E6DF",             // the reference's soft "+" bar / inactive fills
    primary: GREEN,                                  // big pill buttons — StromPulse green in every theme
    onPrimary: "#FFFFFF",
    accent: GREEN,                                   // StromPulse green — active states, highlights
    accentText: dark ? "#3BE0A8" : "#079A63",        // green that is readable as text on light cards
    accentSoft: dark ? "rgba(16,190,126,0.18)" : "#DAF6EA",
    danger: "#EF4444",
    dangerSoft: dark ? "rgba(239,68,68,0.16)" : "#FDE7E7",
    warn: "#F59E0B",
    nav: "#1E2220",                                   // floating bottom bar
    shadow: dark
      ? {}
      : { shadowColor: "#5B5446", shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  };
};

export type FreshTokens = ReturnType<typeof useFresh>;
