import React from "react";
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, ScrollView, Platform } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";

const MySubscriptionsScreen = ({ navigation }: any) => {
  const { theme, isDarkMode } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: isDarkMode ? "#0E110F" : theme.pageBg }}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={24} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>My Subscriptions</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 24 }}>
        
        {/* Active Plan */}
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>CURRENT PLAN</Text>
        <View style={[styles.card, { backgroundColor: isDarkMode ? "#171C19" : "#FFFFFF", borderColor: "#10BE7E" }]}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {/* Changed from "flash-circle" to "lightning-bolt-circle" */}
              <MaterialCommunityIcons name="lightning-bolt-circle" size={24} color="#10BE7E" style={{ marginRight: 8 }} />
              <Text style={[styles.planTitle, { color: theme.textPrimary }]}>Strompulse Basic</Text>
            </View>
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>ACTIVE</Text>
            </View>
          </View>
          <Text style={[styles.planDesc, { color: theme.textSecondary }]}>Free access to regional power grids, community outage alerts, and basic live tracking capabilities.</Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? 20 : 10, paddingBottom: 10 },
  iconBtn: { width: 40, height: 40, justifyContent: "center", alignItems: "center" },
  headerTitle: { fontSize: 16, fontFamily: "SoraTitle-Bold" },
  sectionTitle: { fontSize: 11, fontFamily: "Chirp-Bold", letterSpacing: 1.5, marginBottom: 12, marginLeft: 4 },
  card: { padding: 20, borderRadius: 24, borderWidth: 1.5, marginBottom: 24 },
  planTitle: { fontSize: 16, fontFamily: "Chirp-Heavy" },
  activeBadge: { backgroundColor: "rgba(16,190,126,0.15)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  activeBadgeText: { color: "#10BE7E", fontSize: 10, fontFamily: "Chirp-Bold" },
  planDesc: { fontSize: 13, fontFamily: "Chirp-Medium", lineHeight: 20 },
  upgradeBtn: { marginTop: 16, paddingVertical: 12, borderRadius: 14, alignItems: "center" },
  upgradeBtnText: { fontSize: 13, fontFamily: "Chirp-Bold" }
});

export default MySubscriptionsScreen;