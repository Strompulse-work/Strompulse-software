// src/components/SafetyToolsStrip.tsx — every safety feature in ONE horizontal slider on the
// Security tab, each box the same size and look as the Preferences / Analytics boxes:
// Fake call · Copy location · Flashlight · Local security · Police · Ambulance · Safety tips.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, TouchableOpacity, Linking, Alert, Modal, Vibration, View, AppState, Platform, Dimensions } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import * as Location from "expo-location";
import * as Clipboard from "expo-clipboard";
import { PhoneIncoming, CopySimple, Flashlight, ShieldCheck, Siren, FirstAidKit, Phone, Lightbulb } from "phosphor-react-native";
import { F, useFresh } from "../theme/fresh";
import { DEFAULT_SECURITY_SETTINGS, SecuritySettings, loadSecuritySettings, googleMapsLink } from "../utils/securityConfig";

// Same width as one of the two Preferences / Analytics boxes (18 px page padding, 10 px gap)
const CARD_W = Math.floor((Dimensions.get("window").width - 36 - 10) / 2);

/** Bubble icon · title · one line of detail — the Preferences / Analytics box look. */
const Card = ({ Icon, color, title, sub, onPress, active, children }: any) => {
  const T = useFresh();
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={{ marginRight: 10 }}>
      <XStack width={CARD_W} backgroundColor={T.card} borderRadius={24} padding={12} alignItems="center" gap={10}
        borderWidth={active ? 1.5 : 0} borderColor={color} {...T.shadow}>
        {children || (
          <YStack width={44} height={44} borderRadius={22} backgroundColor={`${color}1F`} justifyContent="center" alignItems="center">
            <Icon size={22} color={color} weight="duotone" />
          </YStack>
        )}
        <YStack flex={1}>
          <TText fontFamily={F.b} fontSize={14} color={T.ink} numberOfLines={1}>{title}</TText>
          <TText fontFamily={F.r} fontSize={11.5} color={T.sub} numberOfLines={1}>{sub}</TText>
        </YStack>
      </XStack>
    </TouchableOpacity>
  );
};

const SafetyToolsStrip = ({ navigation }: { navigation: any }) => {
  const T = useFresh();
  const [settings, setSettings] = useState<SecuritySettings>(DEFAULT_SECURITY_SETTINGS);

  // ---------- flashlight ----------
  const [permission, requestPermission] = useCameraPermissions();
  const [flashOn, setFlashOn] = useState(false);
  // The torch can only be switched on after the camera session is running
  const [cameraReady, setCameraReady] = useState(false);
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const torchMounted = flashOn && !!permission?.granted && isFocused && appActive;

  // ---------- fake call ----------
  const [fakeVisible, setFakeVisible] = useState(false);
  const [fakePending, setFakePending] = useState(false);
  const [fakeState, setFakeState] = useState<"incoming" | "active">("incoming");
  const [fakeTimer, setFakeTimer] = useState(0);
  const callInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [copying, setCopying] = useState(false);

  useFocusEffect(useCallback(() => { loadSecuritySettings().then(setSettings).catch(() => {}); }, []));

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => { if (!torchMounted) setCameraReady(false); }, [torchMounted]);
  // Leaving the tab switches the torch off so it never stays on by accident
  useEffect(() => { if (!isFocused) setFlashOn(false); }, [isFocused]);
  useEffect(() => () => {
    Vibration.cancel();
    if (callInterval.current) clearInterval(callInterval.current);
    if (ringTimeout.current) clearTimeout(ringTimeout.current);
  }, []);

  const call = (number: string) => Linking.openURL(`tel:${number}`).catch(() => Alert.alert("Error", "Unable to open the phone dialer."));

  const callLocalSecurity = () => {
    if (!settings.localSecurityPhone) {
      Alert.alert("No local security contact", "Add your estate security, vigilante or guard in Security Preferences to call them in one tap.", [
        { text: "Cancel", style: "cancel" },
        { text: "Set up", onPress: () => navigation.navigate("SafetySettingsScreen") },
      ]);
      return;
    }
    call(settings.localSecurityPhone);
  };

  const toggleFlash = async () => {
    if (!permission?.granted) {
      const r = await requestPermission();
      if (!r.granted) { Alert.alert("Permission denied", "Camera permission is needed to use the flashlight."); return; }
    }
    setFlashOn((v) => !v);
  };

  const startFakeCall = () => {
    if (fakePending) return;
    setFakePending(true);
    ringTimeout.current = setTimeout(() => {
      setFakePending(false);
      setFakeState("incoming");
      setFakeTimer(0);
      setFakeVisible(true);
      Vibration.vibrate([1000, 1500], true);
    }, 3000);
  };
  const acceptFakeCall = () => {
    Vibration.cancel();
    setFakeState("active");
    if (callInterval.current) clearInterval(callInterval.current);
    callInterval.current = setInterval(() => setFakeTimer((t) => t + 1), 1000);
  };
  const endFakeCall = () => {
    Vibration.cancel();
    if (callInterval.current) clearInterval(callInterval.current);
    callInterval.current = null;
    setFakeVisible(false);
  };

  const copyLocation = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { Alert.alert("Location needed", "Allow location access to copy your live location."); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await Clipboard.setStringAsync(googleMapsLink(loc.coords.latitude, loc.coords.longitude));
      Alert.alert("Link copied", "Your current location link was copied. Paste it in any chat to share where you are.");
    } catch {
      Alert.alert("Couldn't get location", "Make sure location services are on and try again.");
    } finally {
      setCopying(false);
    }
  };

  const fmt = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  return (
    <YStack>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 10 }} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 6 }}>
        {/* Quick tools */}
        <Card Icon={PhoneIncoming} color="#F59E0B" title="Fake call" onPress={startFakeCall}
          sub={fakePending ? "Ringing in 3 seconds…" : `From "${settings.fakeCallName}"`} />
        <Card Icon={CopySimple} color="#3B82F6" title="Copy location" onPress={copyLocation}
          sub={copying ? "Getting location…" : "Share where you are"} />
        <Card Icon={Flashlight} color={T.accent} title="Flashlight" onPress={toggleFlash} active={flashOn}
          sub={flashOn ? (cameraReady ? "On · tap to turn off" : "Turning on…") : "Turn on your torch"}>
          {/* The camera must be a real, visible view for the torch to stay on */}
          {torchMounted ? (
            <View style={{ width: 44, height: 44, borderRadius: 22, overflow: "hidden", backgroundColor: "#000" }}>
              <CameraView
                style={{ width: 44, height: 44 }}
                facing="back"
                enableTorch={cameraReady}
                onCameraReady={() => setTimeout(() => setCameraReady(true), 150)}
                onMountError={() => {
                  setFlashOn(false);
                  Alert.alert("Flashlight unavailable", "The camera is being used by another app or this device has no flashlight.");
                }}
              />
            </View>
          ) : undefined}
        </Card>

        {/* Emergency calls */}
        <Card Icon={ShieldCheck} color={T.accent} onPress={callLocalSecurity}
          title={settings.localSecurityName || "Local security"}
          sub={settings.localSecurityPhone ? `Call ${settings.localSecurityPhone}` : "Not set · tap to add"} />
        <Card Icon={Siren} color="#3B82F6" title="Police" sub={`Call ${settings.policeNumber}`} onPress={() => call(settings.policeNumber)} />
        <Card Icon={FirstAidKit} color="#EF4444" title="Ambulance" sub={`Call ${settings.ambulanceNumber}`} onPress={() => call(settings.ambulanceNumber)} />

        {/* Tips */}
        <Card Icon={Lightbulb} color="#F59E0B" title="Safety tips" sub="Stay safe day to day" onPress={() => navigation.navigate("SafetyTipsScreen")} />
      </ScrollView>

      {/* ---------- fake call screen ---------- */}
      <Modal visible={fakeVisible} animationType="fade" transparent={false} onRequestClose={endFakeCall} statusBarTranslucent>
        <YStack flex={1} backgroundColor="#111827" paddingTop={Platform.OS === "ios" ? 90 : 70} paddingBottom={60} justifyContent="space-between" alignItems="center">
          <YStack alignItems="center">
            <YStack width={96} height={96} borderRadius={48} backgroundColor="#374151" justifyContent="center" alignItems="center" marginBottom={20}>
              <TText fontFamily={F.b} fontSize={40} color="#FFFFFF">{settings.fakeCallName.charAt(0).toUpperCase()}</TText>
            </YStack>
            <TText fontFamily={F.b} fontSize={34} color="#FFFFFF" marginBottom={12}>{settings.fakeCallName}</TText>
            <TText fontFamily={F.m} fontSize={18} color="#9CA3AF">{fakeState === "incoming" ? "mobile" : fmt(fakeTimer)}</TText>
          </YStack>
          {fakeState === "incoming" ? (
            <XStack width="100%" justifyContent="space-evenly" paddingHorizontal={40}>
              <TouchableOpacity onPress={endFakeCall}>
                <YStack alignItems="center">
                  <YStack width={76} height={76} borderRadius={38} backgroundColor="#EF4444" justifyContent="center" alignItems="center" marginBottom={12}>
                    <Ionicons name="call-outline" size={36} color="#FFF" style={{ transform: [{ rotate: "135deg" }] }} />
                  </YStack>
                  <TText fontFamily={F.m} fontSize={15} color="#FFF">Decline</TText>
                </YStack>
              </TouchableOpacity>
              <TouchableOpacity onPress={acceptFakeCall}>
                <YStack alignItems="center">
                  <YStack width={76} height={76} borderRadius={38} backgroundColor="#22C55E" justifyContent="center" alignItems="center" marginBottom={12}>
                    <Phone size={34} color="#FFF" weight="fill" />
                  </YStack>
                  <TText fontFamily={F.m} fontSize={15} color="#FFF">Accept</TText>
                </YStack>
              </TouchableOpacity>
            </XStack>
          ) : (
            <TouchableOpacity onPress={endFakeCall}>
              <YStack alignItems="center">
                <YStack width={76} height={76} borderRadius={38} backgroundColor="#EF4444" justifyContent="center" alignItems="center" marginBottom={12}>
                  <Ionicons name="call-outline" size={36} color="#FFF" style={{ transform: [{ rotate: "135deg" }] }} />
                </YStack>
                <TText fontFamily={F.m} fontSize={15} color="#FFF">End call</TText>
              </YStack>
            </TouchableOpacity>
          )}
        </YStack>
      </Modal>
    </YStack>
  );
};

export default SafetyToolsStrip;
