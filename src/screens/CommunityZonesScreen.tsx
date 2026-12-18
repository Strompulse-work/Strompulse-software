// src/screens/CommunityZonesScreen.tsx — one StromPulse area (params: { areaId, areaName })
import React, { useEffect, useState } from "react";
import { StatusBar, TouchableOpacity, SafeAreaView, Platform, ScrollView, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PushPin, House } from "phosphor-react-native";
import { GradientFill } from "../components/GreenGradient";
import { notifyNotificationsChanged } from "../utils/notificationCenter";
import { syncHomePowerSubscription, HOME_LOCATION_KEY } from "../utils/homePower";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import { DEVICE_LOCATIONS } from "../constants/gridLocations";
import ZoneAnalytics from "../components/ZoneAnalytics";

const CommunityZonesScreen = ({ route, navigation }: any) => {
  const { theme, isDarkMode } = useTheme();
  const { areaId, areaName } = route.params || {};
  const displayTitle = areaName || (DEVICE_LOCATIONS as any)[areaId]?.name || "Unknown Area";

  // Small "Pin as home" button: this area becomes the home address (power alerts follow it)
  const [isHome, setIsHome] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(HOME_LOCATION_KEY).then((v) => {
      try { setIsHome(!!v && JSON.parse(v)?.id === areaId); } catch {}
    });
  }, [areaId]);
  const pinAsHome = async () => {
    const meta: any = (DEVICE_LOCATIONS as any)[areaId];
    if (!meta) return;
    const toSave = { id: areaId, name: displayTitle, lat: meta.lat, lng: meta.lng, isCustom: false, city: meta.city || "Ibadan" };
    await AsyncStorage.setItem(HOME_LOCATION_KEY, JSON.stringify(toSave));
    notifyNotificationsChanged();
    syncHomePowerSubscription(toSave);
    setIsHome(true);
    Alert.alert("Home address set", `${displayTitle} is now your home. You'll be notified when power goes off or comes back here.`);
  };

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
          {isHome ? (
            <XStack height={30} paddingHorizontal={10} borderRadius={15} backgroundColor={isDarkMode ? "rgba(16,190,126,0.16)" : "#E3F7EE"} alignItems="center" gap={4}>
              <House size={12} color="#079A63" weight="fill" />
              <TText fontFamily="Chirp-Bold" fontSize={11} color="#079A63">Home</TText>
            </XStack>
          ) : (
            <TouchableOpacity onPress={pinAsHome} activeOpacity={0.85}>
              <XStack height={30} paddingHorizontal={11} borderRadius={15} alignItems="center" gap={4} overflow="hidden">
                <GradientFill radius={15} />
                <PushPin size={12} color="#FFF" weight="fill" />
                <TText fontFamily="Chirp-Bold" fontSize={11} color="#FFF">Pin as home</TText>
              </XStack>
            </TouchableOpacity>
          )}
        </XStack>
      </SafeAreaView>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40, paddingTop: 4 }}>
        <ZoneAnalytics areaId={areaId} areaName={displayTitle} />
      </ScrollView>
    </YStack>
  );
};

export default CommunityZonesScreen;
