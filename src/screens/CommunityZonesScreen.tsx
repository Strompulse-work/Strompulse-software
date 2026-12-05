// src/screens/CommunityZonesScreen.tsx — one StromPulse area (params: { areaId, areaName })
import React from "react";
import { StatusBar, TouchableOpacity, SafeAreaView, Platform, ScrollView } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import { DEVICE_LOCATIONS } from "../constants/gridLocations";
import ZoneAnalytics from "../components/ZoneAnalytics";

const CommunityZonesScreen = ({ route, navigation }: any) => {
  const { theme, isDarkMode } = useTheme();
  const { areaId, areaName } = route.params || {};
  const displayTitle = areaName || (DEVICE_LOCATIONS as any)[areaId]?.name || "Unknown Area";

  return (
    <YStack flex={1} backgroundColor={isDarkMode ? "#0E110F" : theme.pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} backgroundColor={isDarkMode ? "#0E110F" : theme.pageBg} />

      <SafeAreaView style={{ zIndex: 10 }}>
        <XStack alignItems="center" paddingHorizontal={24} paddingTop={Platform.OS === "android" ? 20 : 10} paddingBottom={16}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: isDarkMode ? "#1F2622" : "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: isDarkMode ? "#252C28" : theme.divider }}>
            <Feather name="chevron-left" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <YStack marginLeft={16} flex={1}>
            <TText fontFamily="Chirp-Heavy" fontSize={18} color={theme.textPrimary} numberOfLines={1}>{displayTitle}</TText>
            <TText fontFamily="Chirp-Medium" fontSize={10} color={theme.textSecondary} marginTop={2} letterSpacing={1}>COMMUNITY ZONE · LIVE</TText>
          </YStack>
        </XStack>
      </SafeAreaView>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40, paddingTop: 4 }}>
        <ZoneAnalytics areaId={areaId} areaName={displayTitle} />
      </ScrollView>
    </YStack>
  );
};

export default CommunityZonesScreen;
