import React, { useState, useCallback, useRef, useEffect } from "react";
import { StatusBar, TouchableOpacity, SafeAreaView, ScrollView, Platform, Linking, Alert, Modal, Vibration, View, Switch } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { AppState } from "react-native";
import * as Location from "expo-location";
import * as Clipboard from "expo-clipboard";
import {
  DEFAULT_SECURITY_SETTINGS, SecuritySettings, loadSecuritySettings, getSmsSosQuota, SmsQuota, SMS_SOS_MONTHLY_LIMIT, googleMapsLink,
} from "../utils/securityConfig";

const SafetyToolsScreen = ({ navigation }: any) => {
  const { theme, isDarkMode } = useTheme();
  const cardBg = isDarkMode ? "#171C19" : "#FFFFFF";
  const divider = isDarkMode ? "#252C28" : theme.soft;

  const [permission, requestPermission] = useCameraPermissions();
  const [isFlashlightOn, setIsFlashlightOn] = useState(false);
  // The torch can only be switched on AFTER the camera session is running.
  // Turning it on at mount (before onCameraReady) is what made it flash and switch off.
  const [cameraReady, setCameraReady] = useState(false);
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [settings, setSettings] = useState<SecuritySettings>(DEFAULT_SECURITY_SETTINGS);
  const [quota, setQuota] = useState<SmsQuota>({ used: 0, remaining: SMS_SOS_MONTHLY_LIMIT, limit: SMS_SOS_MONTHLY_LIMIT });
  const [copying, setCopying] = useState(false);

  const [isFakeCallVisible, setIsFakeCallVisible] = useState(false);
  const [isFakeCallPending, setIsFakeCallPending] = useState(false);
  const [fakeCallTimer, setFakeCallTimer] = useState(0);
  const [fakeCallState, setFakeCallState] = useState<"incoming" | "active">("incoming");
  const callIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadSecuritySettings().then(setSettings);
      getSmsSosQuota().then(setQuota);
    }, [])
  );

  // Track foreground/background — the OS stops the camera (and torch) in the background
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  const torchMounted = isFlashlightOn && !!permission?.granted && isFocused && appActive;

  // Whenever the camera is unmounted, it must report ready again before the torch is enabled
  useEffect(() => {
    if (!torchMounted) setCameraReady(false);
  }, [torchMounted]);

  // Leaving the screen switches the torch off so it never stays on by accident
  useEffect(() => {
    if (!isFocused) setIsFlashlightOn(false);
  }, [isFocused]);

  useEffect(() => {
    return () => {
      Vibration.cancel();
      if (callIntervalRef.current) clearInterval(callIntervalRef.current);
      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
    };
  }, []);

  const handleCall = (number: string) => {
    Linking.openURL(`tel:${number}`).catch(() => Alert.alert("Error", "Unable to open the phone dialer."));
  };

  const callLocalSecurity = () => {
    if (!settings.localSecurityPhone) {
      Alert.alert("No Local Security Contact", "Add your local security contact (estate security, vigilante, guard) in Security Preferences to call them in one tap.", [
        { text: "Cancel", style: "cancel" },
        { text: "Set Up", onPress: () => navigation.navigate("SafetySettingsScreen") },
      ]);
      return;
    }
    handleCall(settings.localSecurityPhone);
  };

  const toggleFlashlight = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert("Permission Denied", "Camera permission is required to use the flashlight.");
        return;
      }
    }
    setIsFlashlightOn((v) => !v);
  };

  const startFakeCallSequence = () => {
    if (isFakeCallPending) return;
    setIsFakeCallPending(true);
    ringTimeoutRef.current = setTimeout(() => {
      setIsFakeCallPending(false);
      setFakeCallState("incoming");
      setFakeCallTimer(0);
      setIsFakeCallVisible(true);
      Vibration.vibrate([1000, 1500], true);
    }, 3000);
  };

  const acceptFakeCall = () => {
    Vibration.cancel();
    setFakeCallState("active");
    if (callIntervalRef.current) clearInterval(callIntervalRef.current);
    callIntervalRef.current = setInterval(() => setFakeCallTimer((prev) => prev + 1), 1000);
  };

  const endFakeCall = () => {
    Vibration.cancel();
    if (callIntervalRef.current) clearInterval(callIntervalRef.current);
    callIntervalRef.current = null;
    setIsFakeCallVisible(false);
  };

  const copyLiveLocation = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Location needed", "Allow location access to copy your live location.");
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await Clipboard.setStringAsync(googleMapsLink(loc.coords.latitude, loc.coords.longitude));
      Alert.alert("Link Copied", "Your current location link was copied. Paste it in any chat to share where you are.");
    } catch {
      Alert.alert("Couldn't get location", "Please make sure location services are turned on and try again.");
    } finally {
      setCopying(false);
    }
  };

  const tipSections = [
    {
      title: "HOW SOS IS DELIVERED",
      tips: [
        { title: "Tap SOS once — 5 seconds to cancel", desc: "Tap the SOS button and a 5-second countdown starts. Tap Cancel if it was a mistake; otherwise your alert is sent automatically.", icon: "alert-triangle", color: "#EF4444" },
        { title: "Online SOS — in-app & WhatsApp", desc: "With internet, your emergency contacts (and any community set to receive SOS) get an instant StromPulse alert with your live location, and WhatsApp opens with your message ready.", icon: "wifi", color: "#10BE7E" },
        { title: "Offline SOS — SMS", desc: "With no internet, SOS is sent by SMS. You need mobile network signal, but not data.", icon: "wifi-off", color: "#3B82F6" },
        { title: `SMS limit: ${SMS_SOS_MONTHLY_LIMIT} per month`, desc: `You can send up to ${SMS_SOS_MONTHLY_LIMIT} SMS SOS alerts each month. It resets on the 1st. You have ${quota.remaining} of ${quota.limit} left this month.`, icon: "message-square", color: "#F59E0B" },
      ],
    },
    {
      title: "WHICH FEATURE TO USE",
      tips: [
        { title: "SOS — you need help now", desc: "A one-time emergency alert with your location goes to your emergency contacts.", icon: "alert-octagon", color: "#EF4444" },
        { title: "Share My Journey — you're travelling", desc: "Contacts or a whole community follow your trip live until you check in. Purpose and destination are optional.", icon: "navigation", color: "#10BE7E" },
        { title: "Communities — your circles", desc: "Create groups like Family or Work and share a journey or SOS with everyone in the group at once. Members can see who else is in the group.", icon: "users", color: "#8B5CF6" },
        { title: "Automatic Location Sharing — daily check-ins", desc: "Sends your location to your contacts 1, 2 or 3 times a day. Set it in Security Preferences.", icon: "map-pin", color: "#3B82F6" },
      ],
    },
    {
      title: "GENERAL SAFETY",
      tips: [
        { title: "In immediate danger, don't hesitate", desc: "If you feel unsafe right now, tap SOS immediately — you can always explain later.", icon: "zap", color: "#EF4444" },
        { title: "Fire emergency", desc: "Get yourself and others out first. Alert people nearby, then use SOS once you're safely away from the building.", icon: "alert-circle", color: "#F59E0B" },
        { title: "Travelling at night", desc: "Start Share My Journey before you set off so your contacts can follow your route in real time.", icon: "moon", color: "#F59E0B" },
        { title: "Set a local security contact", desc: "Your estate security or vigilante is usually the fastest help nearby. Add them in Security Preferences and turn on \"Automatically add to SOS\".", icon: "shield", color: "#10BE7E" },
        { title: "Keep contacts current", desc: "Review your Emergency Contacts and Communities every few months — numbers and relationships change.", icon: "users", color: "#3B82F6" },
        { title: "Know what's nearby", desc: "Check the closest hospitals, pharmacies and police stations on routes you travel often.", icon: "map", color: "#10BE7E" },
      ],
    },
  ];

  const formatTimer = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

  const CallBadge = ({ color }: { color: string }) => (
    <YStack width={36} height={36} borderRadius={18} backgroundColor={color} justifyContent="center" alignItems="center">
      <Feather name="phone" size={16} color="#FFF" />
    </YStack>
  );

  const ToolRow = ({ icon, iconColor, title, subtitle, onPress, trailing, isLast, titleColor }: any) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
      <XStack padding={20} alignItems="center" borderBottomWidth={isLast ? 0 : 1} borderBottomColor={divider}>
        <YStack width={44} height={44} borderRadius={22} backgroundColor={`${iconColor}1A`} justifyContent="center" alignItems="center" marginRight={16}>
          <Feather name={icon} size={20} color={iconColor} />
        </YStack>
        <YStack flex={1} paddingRight={10}>
          <TText fontFamily="Chirp-Heavy" fontSize={15} color={titleColor || theme.textPrimary} marginBottom={2}>{title}</TText>
          <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary}>{subtitle}</TText>
        </YStack>
        {trailing}
      </XStack>
    </TouchableOpacity>
  );

  return (
    <YStack flex={1} backgroundColor={isDarkMode ? "#0E110F" : theme.pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />

      <Modal visible={isFakeCallVisible} animationType="fade" transparent={false} onRequestClose={endFakeCall}>
        <YStack flex={1} backgroundColor="#111827" paddingTop={80} paddingBottom={60} justifyContent="space-between" alignItems="center">
          <YStack alignItems="center">
            <YStack width={96} height={96} borderRadius={48} backgroundColor="#374151" justifyContent="center" alignItems="center" marginBottom={20}>
              <TText fontFamily="Chirp-Heavy" fontSize={40} color="#FFFFFF">{settings.fakeCallName.charAt(0).toUpperCase()}</TText>
            </YStack>
            <TText fontFamily="Chirp-Heavy" fontSize={36} color="#FFFFFF" marginBottom={12}>{settings.fakeCallName}</TText>
            <TText fontFamily="Chirp-Medium" fontSize={18} color="#9CA3AF">{fakeCallState === "incoming" ? "mobile" : formatTimer(fakeCallTimer)}</TText>
          </YStack>

          {fakeCallState === "incoming" ? (
            <XStack width="100%" justifyContent="space-evenly" paddingHorizontal={40}>
              <TouchableOpacity onPress={endFakeCall}>
                <YStack alignItems="center">
                  <YStack width={76} height={76} borderRadius={38} backgroundColor="#EF4444" justifyContent="center" alignItems="center" marginBottom={12}>
                    <Ionicons name="call-outline" size={36} color="#FFF" style={{ transform: [{ rotate: "135deg" }] }} />
                  </YStack>
                  <TText fontFamily="Chirp-Medium" fontSize={15} color="#FFF">Decline</TText>
                </YStack>
              </TouchableOpacity>
              <TouchableOpacity onPress={acceptFakeCall}>
                <YStack alignItems="center">
                  <YStack width={76} height={76} borderRadius={38} backgroundColor="#22C55E" justifyContent="center" alignItems="center" marginBottom={12}>
                    <Ionicons name="call-outline" size={36} color="#FFF" />
                  </YStack>
                  <TText fontFamily="Chirp-Medium" fontSize={15} color="#FFF">Accept</TText>
                </YStack>
              </TouchableOpacity>
            </XStack>
          ) : (
            <TouchableOpacity onPress={endFakeCall}>
              <YStack alignItems="center">
                <YStack width={76} height={76} borderRadius={38} backgroundColor="#EF4444" justifyContent="center" alignItems="center" marginBottom={12}>
                  <Ionicons name="call-outline" size={36} color="#FFF" style={{ transform: [{ rotate: "135deg" }] }} />
                </YStack>
                <TText fontFamily="Chirp-Medium" fontSize={15} color="#FFF">End Call</TText>
              </YStack>
            </TouchableOpacity>
          )}
        </YStack>
      </Modal>

      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={24} paddingTop={Platform.OS === "android" ? 20 : 10} paddingBottom={24}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: isDarkMode ? "#1F2622" : "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: isDarkMode ? "#252C28" : theme.divider }}>
            <Feather name="chevron-left" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <YStack marginLeft={16}>
            <TText fontFamily="Chirp-Heavy" fontSize={18} color={theme.textPrimary}>Safety Tools</TText>
            <TText fontFamily="Chirp-Medium" fontSize={10} color={theme.textSecondary} marginTop={2} letterSpacing={1}>GROUPS, TOOLS, EMERGENCY CALLS & TIPS</TText>
          </YStack>
        </XStack>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40 }}>
          <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5} marginBottom={12} marginLeft={4}>GROUPS & HISTORY</TText>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={divider} overflow="hidden" marginBottom={28}>
            <ToolRow icon="users" iconColor="#8B5CF6" title="Safety groups" subtitle="Family, work… share journeys and SOS with a whole group" onPress={() => navigation.navigate("CommunitiesScreen")} trailing={<Feather name="chevron-right" size={18} color={theme.textSecondary} />} />
            <ToolRow isLast icon="bar-chart-2" iconColor="#10BE7E" title="Safety analytics" subtitle="Your SOS, journeys and location shares over time" onPress={() => navigation.navigate("SafetyAnalyticsScreen")} trailing={<Feather name="chevron-right" size={18} color={theme.textSecondary} />} />
          </YStack>

          <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5} marginBottom={12} marginLeft={4}>QUICK TOOLS</TText>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={divider} overflow="hidden">
            <ToolRow
              icon="phone-incoming" iconColor="#F59E0B"
              title="Fake Call"
              subtitle={isFakeCallPending ? "Your phone will ring in 3 seconds..." : `Simulate a call from "${settings.fakeCallName}" to exit a situation`}
              onPress={startFakeCallSequence}
              trailing={
                <YStack paddingHorizontal={12} paddingVertical={8} borderRadius={14} backgroundColor={isFakeCallPending ? (isDarkMode ? "#252C28" : theme.divider) : "#F59E0B"}>
                  <TText fontFamily="Chirp-Bold" fontSize={11} color={isFakeCallPending ? theme.textSecondary : "#FFF"}>{isFakeCallPending ? "Ringing..." : "Start"}</TText>
                </YStack>
              }
            />
            <ToolRow
              icon="copy" iconColor="#3B82F6"
              title="Copy Live Location"
              subtitle={copying ? "Getting your location..." : "Copy a map link of where you are right now"}
              onPress={copyLiveLocation}
              trailing={
                <YStack paddingHorizontal={12} paddingVertical={8} borderRadius={14} backgroundColor="#3B82F6">
                  <TText fontFamily="Chirp-Bold" fontSize={11} color="#FFF">{copying ? "..." : "Copy"}</TText>
                </YStack>
              }
            />
            <ToolRow
              isLast icon="sun" iconColor="#10BE7E"
              title="Flashlight" titleColor={isFlashlightOn ? "#10BE7E" : undefined}
              subtitle={isFlashlightOn ? (cameraReady ? "Torch is ON — stays on until you switch it off" : "Turning on...") : "Turn on your device flashlight"}
              onPress={toggleFlashlight}
              trailing={<Switch value={isFlashlightOn} onValueChange={toggleFlashlight} trackColor={{ false: isDarkMode ? "#252C28" : theme.divider, true: "#10BE7E" }} thumbColor="#FFFFFF" />}
            />
          </YStack>

          {/* The camera must be a real, visible view for the torch to stay on (iOS and Android
              pause hidden 1x1 / transparent cameras, which switches the torch off). */}
          {torchMounted && (
            <XStack marginTop={12} backgroundColor={cardBg} borderRadius={20} borderWidth={1} borderColor="#10BE7E" padding={14} alignItems="center">
              <View style={{ width: 56, height: 56, borderRadius: 14, overflow: "hidden", backgroundColor: "#000", marginRight: 14 }}>
                <CameraView
                  style={{ width: 56, height: 56 }}
                  facing="back"
                  enableTorch={cameraReady}
                  onCameraReady={() => setTimeout(() => setCameraReady(true), 150)}
                  onMountError={() => {
                    setIsFlashlightOn(false);
                    Alert.alert("Flashlight unavailable", "The camera is being used by another app or this device has no flashlight.");
                  }}
                />
              </View>
              <YStack flex={1}>
                <TText fontFamily="Chirp-Heavy" fontSize={14} color="#10BE7E">{cameraReady ? "Flashlight on" : "Starting flashlight..."}</TText>
                <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} marginTop={2}>Keep this screen open. Leaving it turns the torch off.</TText>
              </YStack>
              <TouchableOpacity onPress={() => setIsFlashlightOn(false)}>
                <YStack paddingHorizontal={12} paddingVertical={8} borderRadius={14} backgroundColor="#EF4444">
                  <TText fontFamily="Chirp-Bold" fontSize={11} color="#FFF">Turn Off</TText>
                </YStack>
              </TouchableOpacity>
            </XStack>
          )}

          <YStack height={28} />
          <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5} marginBottom={12} marginLeft={4}>EMERGENCY CALLS</TText>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={divider} overflow="hidden" marginBottom={32}>
            <ToolRow
              icon="shield" iconColor="#10BE7E"
              title={settings.localSecurityName ? `Call ${settings.localSecurityName}` : "Call Local Security"}
              subtitle={settings.localSecurityPhone
                ? `${settings.localSecurityPhone}${settings.addLocalSecurityToSos ? " · also alerted on SOS" : ""}`
                : "Not set — tap to add in Security Preferences"}
              onPress={callLocalSecurity}
              trailing={<CallBadge color="#10BE7E" />}
            />
            <ToolRow icon="phone-call" iconColor="#3B82F6" title="Call Police" subtitle={`Call ${settings.policeNumber}`} onPress={() => handleCall(settings.policeNumber)} trailing={<CallBadge color="#3B82F6" />} />
            <ToolRow isLast icon="plus-circle" iconColor="#EF4444" title="Call Ambulance" subtitle={`Call ${settings.ambulanceNumber}`} onPress={() => handleCall(settings.ambulanceNumber)} trailing={<CallBadge color="#EF4444" />} />
          </YStack>


          {tipSections.map((section) => (
            <YStack key={section.title} marginBottom={28}>
              <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5} marginBottom={12} marginLeft={4}>{section.title}</TText>
              <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={divider} overflow="hidden">
                {section.tips.map((tip, idx) => (
                  <XStack key={tip.title} padding={18} alignItems="flex-start" borderBottomWidth={idx === section.tips.length - 1 ? 0 : 1} borderColor={divider}>
                    <YStack width={40} height={40} borderRadius={20} backgroundColor={`${tip.color}1A`} justifyContent="center" alignItems="center" marginRight={14}>
                      <Feather name={tip.icon as any} size={18} color={tip.color} />
                    </YStack>
                    <YStack flex={1}>
                      <TText fontFamily="Chirp-Heavy" fontSize={14} color={theme.textPrimary} marginBottom={4}>{tip.title}</TText>
                      <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} lineHeight={18}>{tip.desc}</TText>
                    </YStack>
                  </XStack>
                ))}
              </YStack>
            </YStack>
          ))}
        </ScrollView>
      </SafeAreaView>
    </YStack>
  );
};

export default SafetyToolsScreen;