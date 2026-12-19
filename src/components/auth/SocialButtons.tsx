// src/components/auth/SocialButtons.tsx — "Continue with Apple" (iPhone only) and "Continue with Google".
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator, Alert, Platform } from "react-native";
import { AntDesign } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import Constants, { ExecutionEnvironment } from "expo-constants";
import AuthService from "../../services/authService";
import { A } from "./AuthUI";

// Inside Expo Go, Apple signs people in to Expo Go instead of Strompulse, so our server rightly refuses it.
// It works in our own iPhone app (TestFlight and the App Store).
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

const SocialButtons = () => {
  const [busy, setBusy] = useState<"apple" | "google" | null>(null);
  const [apple, setApple] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    AppleAuthentication.isAvailableAsync().then(setApple).catch(() => {});
  }, []);

  // On success the app opens by itself
  const go = async (which: "apple" | "google") => {
    if (busy) return;
    if (which === "apple" && inExpoGo) {
      Alert.alert("Not available in Expo Go", "Continue with Apple only works in the real Strompulse app. While testing here, use your phone number, email or Google.");
      return;
    }
    setBusy(which);
    try {
      const res = which === "apple" ? await AuthService.loginWithApple() : await AuthService.loginWithGoogle();
      const name = which === "apple" ? "Apple" : "Google";
      if (!res.success && !/cancelled/i.test(res.error || "")) Alert.alert(`Continue with ${name}`, res.error || `Couldn't connect to ${name}.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", marginVertical: 14 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: A.line }} />
        <Text style={{ fontFamily: "DMSans_500Medium", fontSize: 12, color: A.sub, marginHorizontal: 12 }}>or</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: A.line }} />
      </View>
      {apple && (
        // Apple requires its own button design
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={27}
          style={{ height: 54, width: "100%", marginBottom: 12, opacity: busy === "apple" ? 0.5 : 1 }}
          onPress={() => go("apple")}
        />
      )}
      <TouchableOpacity onPress={() => go("google")} disabled={!!busy} activeOpacity={0.85}>
        <View style={{ height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: A.line, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
          {busy === "google" ? <ActivityIndicator color={A.ink} /> : (
            <>
              <AntDesign name="google" size={18} color="#EA4335" />
              <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 15, color: A.ink }}>Continue with Google</Text>
            </>
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
};

export default SocialButtons;
