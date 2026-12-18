/**
 * Welcome Screen
 * Clean white background with centered logo, left-aligned typography,
 * and a single wide button to match the new mockup.
 */

import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  Image,
  Platform,
} from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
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
        barStyle="dark-content" // Dark icons for the white background
        backgroundColor="transparent"
        translucent
      />

      <SafeAreaView style={styles.safeArea}>
        {/* CENTER SECTION: Sized-down Logo */}
        <View style={styles.logoContainer}>
          <Image
            source={require("../../assets/images/strompulselogo.png")} // Make sure the image is in this folder!
            style={styles.logo}
          />
        </View>

        {/* BOTTOM SECTION: Left-aligned text & button */}
        <View style={styles.bottomSection}>
          <Text style={styles.subTextLight}>Everything in</Text>
          <Text style={styles.subTextBold}>Your City, Live</Text>
          <View style={styles.features}>
            {FEATURES.map((f) => (
              <View key={f.label} style={styles.featurePill}>
                <Feather name={f.icon} size={14} color={THEME.success} />
                <Text style={styles.featureText}>{f.label}</Text>
              </View>
            ))}
          </View>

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
        </View>
      </SafeAreaView>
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
  logo: {
    width: 180, // Restricts the size so it is not overwhelmingly large
    height: 180,
    resizeMode: "contain",
  },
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
    backgroundColor: THEME.success,
    width: "100%",
    paddingVertical: 18,
    borderRadius: 16, 
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    // Subtle shadow for the button
    shadowColor: THEME.success,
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