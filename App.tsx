/**
 * Root App Component
 * Entry point for the Strompulse / Ibadan Power application
 * Manages authentication state, notification setup, and navigation
 */

import React, { useEffect, useState, useRef } from "react";
import { Text, TextInput, useColorScheme, Platform, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";

// Tamagui Imports
import { TamaguiProvider } from "tamagui";
import tamaguiConfig from "./tamagui.config";

// 1. Import the local font loader from Expo
import { useFonts } from "expo-font";

// Real Sora font, used only where we explicitly want the true Sora look (e.g. the app title)
import { Sora_700Bold as SoraTitleFont } from "@expo-google-fonts/sora";
import {
  DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, DMSans_800ExtraBold,
} from "@expo-google-fonts/dm-sans";

import { supabase } from "./src/config/supabase";
import AuthService from "./src/services/authService";
import { useOnboardingPending } from "./src/utils/onboarding";
import { ThemeProvider } from "./src/theme/ThemeContext";
import RealtimeService from "./src/services/realtimeService";
import RootNavigator from "./src/navigation/RootNavigator";
import { Colors } from "./src/styles/theme";
import CustomSplashScreen, { SPLASH_MS } from "./src/screens/CustomSplashScreen";
import FloatingChatButton from "./src/components/FloatingChatButton";
import ContactAlertBanner from "./src/components/ContactAlertBanner";
import { clearChatIdentity } from "./src/utils/chat";

// Lets the floating chat button navigate and know which screen is showing
const navigationRef = createNavigationContainerRef<any>();

SplashScreen.preventAutoHideAsync();

// 2. Configure foreground notification presentation
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    // While the app is open, chat messages show Strompulse's own banner (FloatingChatButton),
    // so skip the system banner to avoid showing the same message twice.
    const data: any = notification?.request?.content?.data || {};
    // Emergency news (fire, explosion, security alert…) no longer pops up while the app is open
    if (data.type === "news_emergency") {
      return { shouldShowAlert: false, shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false } as any;
    }
    if (data.type === "chat") {
      return { shouldShowAlert: false, shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false } as any;
    }
    return { shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: true, shouldShowBanner: true, shouldShowList: true } as any;
  },
});

// 3. GLOBAL FONT OVERRIDE
// This forces every Text and TextInput component to use Chirp by default
const customTextProps = {
  style: {
    fontFamily: "DMSans_400Regular",
  },
};

// @ts-ignore
Text.defaultProps = Text.defaultProps || {};
// @ts-ignore
Text.defaultProps.style = { ...(Text.defaultProps.style || {}), ...customTextProps.style };

// @ts-ignore
TextInput.defaultProps = TextInput.defaultProps || {};
// @ts-ignore
TextInput.defaultProps.style = { ...(TextInput.defaultProps.style || {}), ...customTextProps.style };

// Helper to register push notifications and create Android channels
async function registerForPushNotificationsAsync() {
  let token;

  if (Platform.OS === "android") {
    // Channel for critical SOS & Journey emergency alerts (Max importance for heads-up drop-downs)
    await Notifications.setNotificationChannelAsync("emergency_alerts", {
      name: "Emergency Alerts",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#EF4444",
      sound: "default",
    });

    // Channel for regular power grid updates
    await Notifications.setNotificationChannelAsync("grid_updates", {
      name: "Grid Updates",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
    });
  }

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      console.log("Failed to get push token: permission not granted.");
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    try {
      const pushTokenData = await Notifications.getExpoPushTokenAsync({
        projectId,
      });
      token = pushTokenData.data;
      console.log("EXPO PUSH TOKEN:", token);
    } catch (e) {
      console.warn("Error retrieving Expo Push Token:", e);
    }
  } else {
    console.log("Physical device required for Push Notifications.");
  }

  return token;
}

export default function App() {
  const [isSignedIn, setIsSignedIn] = useState(false);
  // Sign-up / reset-password steps after the SMS code keep the login screens open until finished
  const onboarding = useOnboardingPending();
  const [isLoading, setIsLoading] = useState(true);
  const [splashGone, setSplashGone] = useState(false);

  const [currentRoute, setCurrentRoute] = useState<string | undefined>();
  const notificationListener = useRef<any>(null);
  const responseListener = useRef<any>(null);

  // Get the native system color scheme for Tamagui
  const colorScheme = useColorScheme();

  // 4. Load fonts. Every screen uses the "Fresh" design typeface (DM Sans):
  //    the older Chirp / Sora names are aliased to DM Sans so all screens match the
  //    Security, Electricity and Stromers tabs without rewriting each one.
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, DMSans_800ExtraBold,

    "Chirp-Regular": DMSans_400Regular,
    "Chirp-Medium": DMSans_500Medium,
    "Chirp-Bold": DMSans_700Bold,
    "Chirp-Heavy": DMSans_800ExtraBold,

    "Sora_400Regular": DMSans_400Regular,
    "Sora_500Medium": DMSans_500Medium,
    "Sora_600SemiBold": DMSans_600SemiBold,
    "Sora_700Bold": DMSans_700Bold,
    "Sora_800ExtraBold": DMSans_800ExtraBold,

    // Real Sora, used only where we explicitly want the true Sora look (e.g. the app title)
    "SoraTitle-Bold": SoraTitleFont,
  });

  useEffect(() => {
    // Clear app icon badges on app open
    Notifications.setBadgeCountAsync(0).catch(() => {});

    // Listen for incoming notifications while app is in foreground
    notificationListener.current = Notifications.addNotificationReceivedListener((notification) => {
      console.log("Notification received in foreground:", notification);
    });

    // Listen for interaction when user taps a notification banner
    responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
      console.log("Notification interacted with:", response);
      Notifications.setBadgeCountAsync(0).catch(() => {});
    });

    return () => {
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
    };
  }, []);

  useEffect(() => {
    if (!fontsLoaded && !fontError) return;

    const bootstrapAsync = async () => {
      try {
        await SplashScreen.hideAsync();

        const [isAuthenticated] = await Promise.all([
          AuthService.isAuthenticated(),
          // Let the logo finish drawing before the app opens
          new Promise((resolve) => setTimeout(resolve, SPLASH_MS)),
        ]);

        setIsSignedIn(isAuthenticated);

        // Register push token and sync with current user in Supabase
        const token = await registerForPushNotificationsAsync();
        if (token) {
          const session = await AuthService.getCurrentSession();
          if (session?.user?.id) {
            await supabase
              .from("profiles")
              .update({ push_token: token })
              .eq("id", session.user.id);
          }
        }
      } catch (err) {
        console.error("Error checking authentication or push registration:", err);
      } finally {
        setIsLoading(false);
      }
    };

    bootstrapAsync();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      const loggedIn = !!session?.access_token;
      setIsSignedIn(loggedIn);
      clearChatIdentity(); // a different account may have signed in

      // Re-sync push token on login using async/await with try-catch
      if (loggedIn && session?.user?.id) {
        registerForPushNotificationsAsync().then(async (token) => {
          if (token) {
            try {
              await supabase
                .from("profiles")
                .update({ push_token: token })
                .eq("id", session.user.id);
            } catch (err) {
              console.warn("Failed to update profile push token:", err);
            }
          }
        });
      }
    });

    return () => {
      subscription?.unsubscribe();
      RealtimeService.unsubscribeAll();
    };
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  const app = (
    <TamaguiProvider config={tamaguiConfig} defaultTheme={Platform.OS === "android" && colorScheme === "dark" ? "dark" : "light"}>
      <ThemeProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <NavigationContainer
            ref={navigationRef}
            onReady={() => setCurrentRoute(navigationRef.getCurrentRoute()?.name)}
            onStateChange={() => setCurrentRoute(navigationRef.getCurrentRoute()?.name)}
            linking={{
              prefixes: ["ibadanpower://", "https://ibadanpower.app"],
              config: {
                screens: {
                  index: "",
                  auth: "auth",
                  "Power Status": {
                    path: "power-status",
                    screens: {
                      CitySelector: "selector",
                      CityDetail: "details",
                    },
                  },
                  Safety: "safety",
                  Feed: "feed",
                  Notifications: "notifications",
                  Profile: "profile",
                },
              } as any,
            }}
          >
            <RootNavigator isSignedIn={isSignedIn && !onboarding} />
          </NavigationContainer>
          {/* Live emergency in Nigeria — shown when people enter the app */}
          {/* The big red emergency banner is switched off: it only ever showed frightening news */}
          {/* SOS from my contacts (red) and journeys shared with me (green) */}
          {isSignedIn && !onboarding && <ContactAlertBanner navigationRef={navigationRef} currentRoute={currentRoute} />}
          {/* Floating chat — over every screen once signed in */}
          {isSignedIn && !onboarding && <FloatingChatButton navigationRef={navigationRef} currentRoute={currentRoute} />}
          <StatusBar style="light" />
        </GestureHandlerRootView>
      </ThemeProvider>
    </TamaguiProvider>
  );

  // The opening screen lifts away over the app.
  // SafeAreaProvider must wrap everything: pop-ups outside the navigator (like "add your phone number") need it too,
  // and without it the app closes itself.
  const backdrop = splashGone ? "#0B3D2A" : "#FFFFFF"; // white while the opening screen is up
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ backgroundColor: backdrop }}>
    <View style={{ flex: 1, backgroundColor: backdrop }}>
      {!isLoading && app}
      {!splashGone && <CustomSplashScreen leaving={!isLoading} onGone={() => setSplashGone(true)} />}
    </View>
    </SafeAreaProvider>
  );
}