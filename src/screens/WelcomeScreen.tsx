/**
 * Welcome Screen
 * Green waves with the logo on top; the words and button rise on white below.
 * The waves flow on into the sign-up and login screens.
 */

import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Platform,
} from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import LogoMark from "../components/brand/LogoMark";
import { Rise, W, WaveEdge, Waves } from "../components/brand/Waves";
import { AuthStackParamList } from "../navigation/AuthNavigator";

type Props = NativeStackScreenProps<AuthStackParamList, "Welcome">;

// Updated Theme Colors for the Light UI
const THEME = {
  success: "#10C55B", // Exact green from your mockup button
  textPrimary: "#1A1A1A", // Dark charcoal for readability on white
  background: "#FFFFFF",
};

// What Strompulse does, in a few words
const FEATURES: { icon: any; label: string }[] = [
  { icon: "zap", label: "Live electricity" },
  { icon: "shield", label: "Safety & SOS" },
  { icon: "globe", label: "News & posts" },
  { icon: "message-circle", label: "Chats" },
];

const WelcomeScreen: React.FC<Props> = ({ navigation }) => {
  const handleGetStarted = () => {
    navigation.navigate("Signup");
  };

  const handleLogIn = () => {
    navigation.navigate("Login");
  };

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
      />

      <View style={styles.safeArea}>
        <View style={styles.logoContainer}>
          <Waves pose="welcome" />
          <Rise delay={350} style={{ alignItems: "center" }}>
            <LogoMark height={116} pulseColor={W.mint} />
            <Text style={styles.brand}>Strompulse</Text>
          </Rise>
          <WaveEdge height={64} />
        </View>

        {/* BOTTOM SECTION: Left-aligned text & button */}
        <View style={styles.bottomSection}>
          <Rise delay={450}>
            <Text style={styles.subTextLight}>Everything in</Text>
            <Text style={styles.subTextBold}>Your City, Live</Text>
          </Rise>
          <Rise delay={450} order={2} style={styles.features}>
            {FEATURES.map((f) => (
              <View key={f.label} style={styles.featurePill}>
                <Feather name={f.icon} size={14} color={THEME.success} />
                <Text style={styles.featureText}>{f.label}</Text>
              </View>
            ))}
          </Rise>

          <Rise delay={450} order={4} style={{ width: "100%" }}>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={handleGetStarted}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryButtonText}>Get Started</Text>
          </TouchableOpacity>

          {/* Minimalist Login Link */}
          <TouchableOpacity onPress={handleLogIn} style={styles.loginLink}>
            <Text style={styles.loginText}>
              Already have an account? <Text style={{ fontFamily: "Sora_700Bold" }}>Log in</Text>
            </Text>
          </TouchableOpacity>
          </Rise>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  features: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 28 },
  featurePill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#EAF8F1", borderRadius: 16, paddingHorizontal: 12, height: 32 },
  featureText: { fontFamily: "Sora_600SemiBold", fontSize: 13, color: THEME.textPrimary },
  container: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  safeArea: {
    flex: 1,
    justifyContent: "space-between",
  },
  logoContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  brand: { fontFamily: "SoraTitle-Bold", fontSize: 24, color: "#FFFFFF", marginTop: 14 },
  bottomSection: {
    paddingHorizontal: 32,
    paddingBottom: Platform.OS === "ios" ? 40 : 32, 
    alignItems: "flex-start", 
  },
  subTextLight: {
    fontSize: 26,
    color: THEME.textPrimary,
    fontFamily: "Sora_600SemiBold",
    marginBottom: -2, 
  },
  subTextBold: {
    fontSize: 38,
    color: THEME.textPrimary,
    fontFamily: "Sora_800ExtraBold", // Heavy bold to match the mockup
    marginBottom: 16,
    letterSpacing: -0.5,
  },
  primaryButton: {
    backgroundColor: W.deep, // the deep green of the opening animation
    width: "100%",
    paddingVertical: 18,
    borderRadius: 16, 
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    // Subtle shadow for the button
    shadowColor: W.deep,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryButtonText: {
    fontSize: 18,
    fontFamily: "Sora_700Bold",
    color: "#FFFFFF", // White text on the green button
  },
  loginLink: {
    alignSelf: "center",
    padding: 10,
  },
  loginText: {
    fontSize: 14,
    color: THEME.textPrimary,
    opacity: 0.8,
    fontFamily: "Sora_500Medium",
  },
});

export default WelcomeScreen;