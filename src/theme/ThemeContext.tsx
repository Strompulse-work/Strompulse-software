// src/theme/ThemeContext.tsx
// Three app themes: Light, Dark and STROMER (mint background, white cards, soft green borders).
// Screens read their colours from `theme` (theme.pageBg, theme.cardBg, theme.divider, theme.soft…).
import React, { createContext, useState, useContext, useEffect, useCallback } from "react";
import { Appearance, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark" | "stromer";

// Colours follow the "Fresh" design (src/theme/fresh.ts) used by the Stromers, Security and
// Electricity tabs, so every older screen that reads `theme` matches them.
export const lightTheme = {
  background: "#F1F0EB",
  cardBg: "#FFFFFF",
  textPrimary: "#1A1C1B",
  textSecondary: "#8B8984",
  textTertiary: "#A9A69F",
  success: "#079A63",
  successBg: "#DDF5EB",
  error: "#EF4444",
  errorBg: "#FDE7E7",
  warning: "#D97706",
  warningBg: "#FEF3C7",
  border: "#E8E5DE",
  primary: "#10BE7E",
  primaryBg: "#DDF5EB",
  // Screen surfaces used across the app
  pageBg: "#F1F0EB",   // warm cream page background
  divider: "#E8E5DE",  // card borders & lines
  soft: "#E8E6DF",     // subtle separators, chips, inputs
  softAlt: "#F8F6F0",  // inner tiles / search fields
  tabBarBg: "#1E2220",
};

export const darkTheme = {
  background: "#0E110F",
  cardBg: "#171C19",
  textPrimary: "#F1F4F2",
  textSecondary: "#8F9A94",
  textTertiary: "#5D6862",
  success: "#10BE7E",
  successBg: "rgba(16,190,126, 0.16)",
  error: "#EF4444",
  errorBg: "rgba(239, 68, 68, 0.16)",
  warning: "#F59E0B",
  warningBg: "rgba(245, 158, 11, 0.15)",
  border: "#252C28",
  primary: "#10BE7E",
  primaryBg: "rgba(16,190,126, 0.16)",
  pageBg: "#0E110F",
  divider: "#252C28",
  soft: "#1F2622",
  softAlt: "#131815",
  tabBarBg: "#1E2220",
};

// STROMER: light layout on a mint background, white cards, soft green borders
export const stromerTheme = {
  ...lightTheme,
  background: "#E8F8F1",
  textPrimary: "#0B2A1F",
  textSecondary: "#4D6F61",
  textTertiary: "#7FA493",
  border: "#C4EBD8",
  primary: "#10BE7E",
  primaryBg: "#D3F5E6",
  pageBg: "#E8F8F1",
  divider: "#C4EBD8",
  soft: "#E6F6EE",
  softAlt: "#F2FBF7",
};

export type Theme = typeof lightTheme;

interface ThemeContextType {
  theme: Theme;
  themeMode: ThemeMode;
  isDarkMode: boolean;   // true only in Dark (Stromer uses the light styling)
  isStromer: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  toggleDarkMode: () => void; // kept for older screens
}

const ThemeContext = createContext<ThemeContextType>({
  theme: lightTheme,
  themeMode: "light",
  isDarkMode: false,
  isStromer: false,
  setThemeMode: () => {},
  toggleDarkMode: () => {},
});

const MODE_KEY = "themeMode";
const LEGACY_DARK_KEY = "isDarkMode";

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeMode, setMode] = useState<ThemeMode>("light");

  // Load the saved choice (and migrate the old dark-mode on/off setting)
  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(MODE_KEY);
        if (saved === "light" || saved === "dark" || saved === "stromer") {
          setMode(saved);
          return;
        }
        const legacy = await AsyncStorage.getItem(LEGACY_DARK_KEY);
        if (legacy !== null && JSON.parse(legacy)) setMode("dark");
      } catch {}
    })();
  }, []);

  // Tell the iPhone which look the app is using, so its clock, battery, keyboard and pop-ups match it
  useEffect(() => {
    if (Platform.OS === "ios") Appearance.setColorScheme(themeMode === "dark" ? "dark" : "light");
  }, [themeMode]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setMode(mode);
    AsyncStorage.setItem(MODE_KEY, mode).catch(() => {});
    AsyncStorage.setItem(LEGACY_DARK_KEY, JSON.stringify(mode === "dark")).catch(() => {});
  }, []);

  const toggleDarkMode = useCallback(() => {
    setThemeMode(themeMode === "dark" ? "light" : "dark");
  }, [themeMode, setThemeMode]);

  const theme = themeMode === "dark" ? darkTheme : themeMode === "stromer" ? stromerTheme : lightTheme;

  return (
    <ThemeContext.Provider
      value={{
        theme,
        themeMode,
        isDarkMode: themeMode === "dark",
        isStromer: themeMode === "stromer",
        setThemeMode,
        toggleDarkMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
