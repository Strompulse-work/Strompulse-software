// src/theme/ThemeContext.tsx
// Three app themes: Light, Dark and STROMER (mint background, white cards, soft green borders).
// Screens read their colours from `theme` (theme.pageBg, theme.cardBg, theme.divider, theme.soft…).
import React, { createContext, useState, useContext, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark" | "stromer";

export const lightTheme = {
  background: "#F4F6F8",
  cardBg: "#FFFFFF",
  textPrimary: "#0F172A",
  textSecondary: "#64748B",
  textTertiary: "#94A3B8",
  success: "#059669",
  successBg: "#D1FAE5",
  error: "#E11D48",
  errorBg: "#FFE4E6",
  warning: "#D97706",
  warningBg: "#FEF3C7",
  border: "#E2E8F0",
  primary: "#0EA5E9",
  primaryBg: "#E0F2FE",
  // Screen surfaces used across the app
  pageBg: "#F8FAFC",   // page background
  divider: "#E2E8F0",  // card borders & lines
  soft: "#F1F5F9",     // subtle separators, chips, inputs
  softAlt: "#F8FAFC",  // inner tiles / search fields
  tabBarBg: "#FFFFFF",
};

export const darkTheme = {
  background: "#12141D",
  cardBg: "#1E202B",
  textPrimary: "#FFFFFF",
  textSecondary: "#8E92A4",
  textTertiary: "#4b5563",
  success: "#00C48A",
  successBg: "rgba(0, 196, 138, 0.16)",
  error: "#FF3B30",
  errorBg: "rgba(255, 59, 48, 0.15)",
  warning: "#FFCC00",
  warningBg: "rgba(255, 204, 0, 0.15)",
  border: "#2C2F3F",
  primary: "#00C48A",
  primaryBg: "rgba(0, 196, 138, 0.16)",
  pageBg: "#0B0F0D",
  divider: "#2D3B34",
  soft: "#1F2E27",
  softAlt: "#1A221E",
  tabBarBg: "#1A221E",
};

// STROMER: light layout on a mint background, white cards, soft green borders
export const stromerTheme = {
  ...lightTheme,
  background: "#E8F8F1",
  textPrimary: "#0B2A1F",
  textSecondary: "#4D6F61",
  textTertiary: "#7FA493",
  border: "#C4EBD8",
  primary: "#00C48A",
  primaryBg: "#D3F5E6",
  pageBg: "#E8F8F1",
  divider: "#C4EBD8",
  soft: "#E6F6EE",
  softAlt: "#F2FBF7",
  tabBarBg: "#FFFFFF",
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