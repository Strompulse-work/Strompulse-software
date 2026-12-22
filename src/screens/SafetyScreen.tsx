import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  Platform, StatusBar, Animated, Dimensions, Easing,
  ScrollView, Alert, TouchableOpacity, View, Image, Switch, StyleSheet, Modal, Vibration, RefreshControl, ActivityIndicator
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import Svg, { Circle, Path as SvgPath } from "react-native-svg";
import TabSafeArea from "../components/TabSafeArea";
import { useTheme } from "../theme/ThemeContext";
import { F, useFreshFonts, useFresh } from "../theme/fresh";
import { FreshHeader, Title, SeeAll, GlowCard, PillButton, StatRow, Bubble, FreshSidebar } from "../components/fresh";
import { GradientFill } from "../components/GreenGradient";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowRight, Siren, WhatsappLogo, ChatText, Shield, ShieldCheck, FirstAidKit, Pill, CheckCircle, MapPin, UserPlus,
  Broadcast, NavigationArrow, GearSix, CaretRight, Path, SquaresFour,
} from "phosphor-react-native";
import * as Location from "expo-location";
import * as Linking from "expo-linking";
import * as SMS from "expo-sms";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import AuthService from "../services/authService";
import { useFocusEffect } from "@react-navigation/native";
import { sendPushAlert } from "../utils/sendAlert";
import { sendSosSms } from "../utils/sosSms";
import { startSosLiveSharing, stopSosLiveSharing, isSosLiveSharing } from "../utils/sosLiveLocation";
import { getMyIdentity, phoneKey } from "../utils/myIdentity";
import { loadGroups, buildRecipients, SafetyGroup, GroupMember } from "../utils/safetyGroups";
import { logSafetyEvent } from "../utils/safetyHistory";
import { registerForPushNotificationsAsync } from "../utils/pushRegistration";
import MapView, { Marker } from "../components/maps";
import { SkeletonSafety } from "../components/Skeleton";
import UserPulseMarker from "../components/UserPulseMarker";
import { JourneyIcon, ToolsIcon } from "../components/AnimatedIcons";
import {
  CONTACTS_KEY, DEFAULT_SECURITY_SETTINGS, SecuritySettings, SmsQuota, SMS_SOS_MONTHLY_LIMIT,
  loadSecuritySettings, getSmsSosQuota, consumeSmsSosQuota, normalizePhone, googleMapsLink,
  getDueAutoShareSlot, markAutoShareSlot,
} from "../utils/securityConfig";
import { BackButton } from "../components/BackButton";
import { exactPlaceName } from "../utils/place";

const { width } = Dimensions.get("window");
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const JOURNEY_KEY = "strompulse_journey_active";
const SOS_COUNTDOWN_SECONDS = 5;
const DEEP_GREENS = ["#22CC8A", "#0B9F68"] as const;
// Room kept at the bottom so nothing hides behind the floating tab bar
const PIN_ICONS: Record<string, string> = { hospital: "plus", pharmacy: "package", police: "shield" };
const TAB_BAR_SPACE = Platform.OS === "ios" ? 118 : 106;
// The green wave above Nearby Help, drawn to the width of the cards
const WAVE_W = width - 36;
const WAVE_H = 54;
const wave = (w: number, h: number) => `M0 ${h * 0.68} C ${w * 0.25} ${h * 0.14}, ${w * 0.5} ${h * 0.14}, ${w * 0.62} ${h * 0.5} S ${w * 0.9} ${h * 0.91}, ${w} ${h * 0.41}`;
const WAVE_LINE = wave(WAVE_W, WAVE_H);
const AVATAR_COLORS = ["#3B82F6", "#8B5CF6", "#F59E0B", "#EC4899", "#14B8A6"];

const GOOGLE_API_KEY = Platform.OS === "ios" ? "AIzaSyCeWigeIvMAGJ_X-qj8UqY6CoGTbzBSHfA" : "AIzaSyB76SNOlgP1dkPZXhlPPIU_650y45Cd1Mo";

const getDistanceFromLatLonInKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const SafetyScreen = ({ navigation, route }: any) => {
  const { isDarkMode } = useTheme();
  const T = useFresh();
  const fontsReady = useFreshFonts();

  const [isJourneyActive, setIsJourneyActive] = useState(false);
  const [alertSent, setAlertSent] = useState(false);
  const [sosChannels, setSosChannels] = useState<string[]>([]);
  const [sosSending, setSosSending] = useState(false);
  const [sosTexted, setSosTexted] = useState<string[]>([]); // who the server texted (phoneKey)
  const [sosWasOnline, setSosWasOnline] = useState(true);
  const [sosMessage, setSosMessage] = useState("");
  const [sosRecipients, setSosRecipients] = useState<GroupMember[]>([]);
  const [sosLiveOn, setSosLiveOn] = useState(isSosLiveSharing());
  const [currentLocation, setCurrentLocation] = useState("Locating...");
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [emergencyContacts, setEmergencyContacts] = useState<any[]>([]);
  const [sosGroups, setSosGroups] = useState<SafetyGroup[]>([]);
  const [settings, setSettings] = useState<SecuritySettings>(DEFAULT_SECURITY_SETTINGS);
  const [smsQuota, setSmsQuota] = useState<SmsQuota>({ used: 0, remaining: SMS_SOS_MONTHLY_LIMIT, limit: SMS_SOS_MONTHLY_LIMIT });
  const [user, setUser] = useState<any>(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const sidebarAnim = useRef(new Animated.Value(width)).current;
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [localName, setLocalName] = useState<string | null>(null);

  const [nearbyHospitals, setNearbyHospitals] = useState<any[]>([]);
  const [nearbyPolice, setNearbyPolice] = useState<any[]>([]);
  const [nearbyPharmacies, setNearbyPharmacies] = useState<any[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // SOS countdown (tap once → 5 s → send, unless cancelled)
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  // Bumped every time the tab opens → the journey icon draws itself for 5 seconds
  const [focusTick, setFocusTick] = useState(0);
  useFocusEffect(useCallback(() => { setFocusTick((n) => n + 1); }, []));

  const fetchEmergencyPlaces = async (lat: number, lng: number) => {
    setNearbyLoading(true);
    try {
      const headers: any = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.location,places.formattedAddress",
      };
      if (Platform.OS === "ios") headers["X-Ios-Bundle-Identifier"] = "com.strompulse.app";
      if (Platform.OS === "android") headers["X-Android-Package"] = "com.strompulse.app";

      const fetchTop3 = async (type: string, fallbackName: string) => {
        const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
          method: "POST",
          headers,
          body: JSON.stringify({
            includedTypes: [type],
            maxResultCount: 10,
            rankPreference: "DISTANCE",
            locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 8000.0 } },
          }),
        });
        const data = await res.json();
        if (!data.places) return [];
        return data.places
          .filter((p: any) => p.location)
          .map((p: any) => {
            const dist = getDistanceFromLatLonInKm(lat, lng, p.location.latitude, p.location.longitude);
            return {
              id: p.id, type,
              name: p.displayName?.text || fallbackName,
              address: p.formattedAddress || "",
              lat: p.location.latitude, lng: p.location.longitude,
              distNum: dist, dist: dist.toFixed(1), time: Math.max(1, Math.round(dist * 3)),
            };
          })
          .sort((a: any, b: any) => a.distNum - b.distNum)
          .slice(0, 3);
      };

      const [h, ph, p] = await Promise.all([
        fetchTop3("hospital", "Hospital"),
        fetchTop3("pharmacy", "Pharmacy"),
        fetchTop3("police", "Police Station"),
      ]);
      setNearbyHospitals(h);
      setNearbyPharmacies(ph);
      setNearbyPolice(p);
    } catch (error) {
    } finally {
      setNearbyLoading(false);
    }
  };

  const runAutoLocationShare = async (s: SecuritySettings, coords: { lat: number; lng: number }, place: string, contacts: any[], name: string) => {
    try {
      if (!s.autoShareFrequency || contacts.length === 0) return;
      const net = await NetInfo.fetch();
      if (!net.isConnected) return;
      const slot = await getDueAutoShareSlot(s.autoShareFrequency);
      if (!slot) return;
      await markAutoShareSlot(slot);
      const phones = contacts.map((c) => normalizePhone(c.phone));
      Promise.resolve(
        sendPushAlert("location_share", `${name} shared their location`, `Scheduled location update: ${place}. ${googleMapsLink(coords.lat, coords.lng)}`, phones, {
          kind: "location", senderName: name, lat: coords.lat, lng: coords.lng,
          recipientNames: contacts.map((c) => c.name),
        })
      ).catch(() => {});
      logSafetyEvent({ type: "location_share", at: Date.now(), recipients: contacts.map((c) => ({ name: c.name, phone: c.phone })) });
    } catch {}
  };

  // Loads everything on the page. `isActive` stops state updates after the screen loses focus.
  const fetchRealtimeData = async (isActive: () => boolean = () => true, runAutoShare = true) => {
    const session = await AuthService.getCurrentSession();
    if (session) {
      setUser(session.user);
      registerForPushNotificationsAsync(session.user.id);
      getMyIdentity().catch(() => {}); // warm up so SOS never waits on it
    }

    const savedAvatar = await AsyncStorage.getItem("global_avatar");
    if (savedAvatar) setLocalAvatar(savedAvatar);
    const savedName = await AsyncStorage.getItem("global_name");
    if (savedName) setLocalName(savedName);

    const s = await loadSecuritySettings();
    if (isActive()) setSettings(s);
    const q = await getSmsSosQuota();
    if (isActive()) setSmsQuota(q);

    const journeyStatus = await AsyncStorage.getItem(JOURNEY_KEY);
    setIsJourneyActive(journeyStatus === "true" || !!route.params?.isJourneyActive);

    let contacts: any[] = [];
    const savedContacts = await AsyncStorage.getItem(CONTACTS_KEY);
    if (savedContacts) contacts = JSON.parse(savedContacts).filter((c: any) => c.isEmergency);
    if (isActive()) setEmergencyContacts(contacts);

    // Communities that the user chose to alert on SOS
    await loadGroups().then(({ mine }) => { if (isActive()) setSosGroups(mine.filter((g) => g.alert_on_sos && g.members.length > 0)); }).catch(() => {});

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === "granted") {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
      if (!isActive()) return;
      setCurrentCoords(coords);
      fetchEmergencyPlaces(coords.lat, coords.lng);

      // Exact place: "Orelope Street, Alimosho, Lagos"
      const place = (await exactPlaceName(coords.lat, coords.lng)) || `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
      if (isActive()) setCurrentLocation(place);

      const name = (session?.user as any)?.full_name || savedName || "Your contact";
      if (runAutoShare) runAutoLocationShare(s, coords, place, contacts, name);
    } else {
      setCurrentLocation("Location Permission Denied");
      setNearbyLoading(false);
        }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchRealtimeData(() => active).catch(() => {});
      return () => { active = false; };
    }, [route.params])
  );

  // Pull down to refresh the whole page (contacts, communities, location, nearby help, SMS quota)
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchRealtimeData(() => true, false);
    } catch {}
    setRefreshing(false);
  };

  useEffect(() => () => { if (countdownTimer.current) clearInterval(countdownTimer.current); }, []);

  // Gentle pulse on the SOS button
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulseAnim, { toValue: 1.06, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulseAnim, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);

  const displayAvatar = localAvatar || user?.avatar_url || user?.user_metadata?.avatar_url || null;
  const fullName = localName || user?.full_name || "Stromer";

  const toggleSidebar = (open: boolean) => {
    if (open) {
      setIsSidebarOpen(true);
      Animated.timing(sidebarAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    } else {
      Animated.timing(sidebarAnim, { toValue: width, duration: 250, useNativeDriver: true }).start(() => setIsSidebarOpen(false));
    }
  };

  const handleLogoutPress = () => {
    toggleSidebar(false);
    Alert.alert("Log Out", "Are you sure you want to log out of your account?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: async () => { try { await AuthService.logout(); } catch (err) {} } },
    ], { cancelable: true });
  };

  // ---------------- SOS ----------------
  const RING = 190;
  const RING_R = RING / 2 - 8;
  const RING_C = 2 * Math.PI * RING_R;
  const ringOffset = ringAnim.interpolate({ inputRange: [0, 1], outputRange: [0, RING_C] });

  // Local security contact joins SOS only when "Automatically add to SOS" is on in Security Preferences
  const localSecurity = settings.addLocalSecurityToSos && settings.localSecurityPhone
    ? { name: settings.localSecurityName || "Local Security", phone: settings.localSecurityPhone }
    : null;

  const recipientsForSos = () => buildRecipients(
    [
      ...emergencyContacts.map((c) => ({ name: c.name, phone: c.phone })),
      ...(localSecurity ? [localSecurity] : []),
    ],
    sosGroups,
  );

  const sendSmsSos = async (message: string, phones: string[]): Promise<boolean> => {
    const quota = await getSmsSosQuota();
    if (quota.remaining <= 0) {
      Alert.alert(
        "SMS SOS limit reached",
        `You've used all ${quota.limit} SMS SOS alerts for this month. The allowance resets on the 1st. Call emergency services instead?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: `Call ${settings.policeNumber}`, onPress: () => Linking.openURL(`tel:${settings.policeNumber}`).catch(() => {}) },
        ]
      );
      return false;
    }
    const available = await SMS.isAvailableAsync();
    if (!available) {
      Alert.alert("SMS unavailable", "This device can't send SMS. Please call emergency services directly.");
      return false;
    }
    const { result } = await SMS.sendSMSAsync(phones, message);
    if (result === "cancelled") return false;
    const q = await consumeSmsSosQuota();
    setSmsQuota(q);
    return true;
  };

  // Opens WhatsApp with the message ready (app link first, then the universal wa.me link)
  const openWhatsApp = async (phone: string, message: string): Promise<boolean> => {
    const num = normalizePhone(phone, false);
    const text = encodeURIComponent(message);
    try {
      await Linking.openURL(`whatsapp://send?phone=${num}&text=${text}`);
      return true;
    } catch {
      try {
        await Linking.openURL(`https://wa.me/${num}?text=${text}`);
        return true;
      } catch {
        return false;
      }
    }
  };

  const fireSosProtocol = async () => {
    setAlertSent(true);
    setSosSending(true);
    setSosTexted([]);
    setSosChannels([]);
    const recipients = recipientsForSos();
    setSosRecipients(recipients);
    const phones = recipients.map((r) => r.phone);
    const groupNames = sosGroups.map((g) => g.name);

    const net = await NetInfo.fetch();
    // Only treat as offline when the phone is clearly offline (null/unknown counts as online)
    const online = net.isConnected !== false && net.isInternetReachable !== false;
    setSosWasOnline(online);

    const userName = user?.full_name || localName || "Someone";
    // Everyone uses the standard Strompulse emergency message (custom messages were removed)
    // Where I am right now, as exactly as possible ("Orelope Street, Alimosho, Lagos")
    let here = currentCoords;
    let place = currentLocation;
    if (settings.locationSharing) {
      try {
        const fresh = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<null>((r) => setTimeout(() => r(null), 3000)),
        ]);
        if (fresh) {
          here = { lat: fresh.coords.latitude, lng: fresh.coords.longitude };
          setCurrentCoords(here);
        }
      } catch {}
      if (here) {
        const exact = await exactPlaceName(here.lat, here.lng, 2500);
        if (exact) { place = exact; setCurrentLocation(exact); }
      }
    }
    const hasPlace = !!place && !/^(Locating|Location Permission)/.test(place);
    const locationLine = settings.locationSharing && hasPlace ? ` My last known location: ${place}.` : "";
    const mapLink = settings.locationSharing && here ? ` ${googleMapsLink(here.lat, here.lng)}` : "";
    // In-app alert: the person already has Strompulse, so no download line
    const appMessage = `🚨 SOS ALERT from ${userName}: I am in an emergency.${locationLine} Please send help immediately.`;
    // SMS / WhatsApp: may go to someone without Strompulse
    const message = `${appMessage.replace(" Please send help immediately.", `${mapLink} Please send help immediately.`)} Download Strompulse to view more details: strompulse.com`;
    setSosMessage(message);

    const channels: string[] = [];

    if (online) {
      // 1) In-app alert + push to every recipient (not awaited, so nothing is delayed)
      if (settings.notifyInApp) {
        Promise.resolve(
          sendPushAlert("emergency", `SOS alert from ${userName}`, appMessage, phones, {
            kind: "sos", senderName: userName,
            recipientNames: recipients.map((r) => r.name),
            ...(localSecurity ? { localSecurityPhone: normalizePhone(localSecurity.phone) } : {}),
            ...(groupNames.length ? { groupName: groupNames.join(", ") } : {}),
            ...(settings.locationSharing && here ? { lat: here.lat, lng: here.lng, place: hasPlace ? place : undefined } : {}),
          })
        ).catch(() => {});
        channels.push("Strompulse in-app alert");
      }
      // Live location for recipients who open the SOS (stops after 1 hour or "I'm Safe")
      if (settings.locationSharing && here) {
        startSosLiveSharing(userName, here, phones).then((ok) => setSosLiveOn(ok)).catch(() => {});
      }
      // 2) SMS to everyone, sent by our server: no SMS app, nothing to press
      if (settings.notifySms) {
        const texted = await sendSosSms(phones, settings.locationSharing ? here : null);
        if (texted.length) {
          channels.push("SMS");
          setSosTexted(texted.map((p) => phoneKey(p)));
          consumeSmsSosQuota().then(setSmsQuota).catch(() => {});
        }
      }
      const textedByServer = channels.includes("SMS");
      // 3) The server couldn't text anyone → the phone's own SMS app, so contacts without Strompulse still hear
      if (!textedByServer && settings.notifySms && (await sendSmsSos(message, phones))) channels.push("SMS");
    } else if (settings.notifySms) {
      // Offline → our server can't be reached, so the phone's own SMS app (needs network signal, not data)
      if (await sendSmsSos(message, phones)) channels.push("SMS");
    }

    setSosChannels(channels);
    setSosSending(false);
    logSafetyEvent({ type: "sos", at: Date.now(), recipients, groupNames, channels });
  };

  // Whatever goes wrong, never leave the screen on "Sending"
  const runSos = () => { fireSosProtocol().catch(() => {}).finally(() => setSosSending(false)); };

  const stopCountdown = () => {
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    countdownTimer.current = null;
    ringAnim.stopAnimation();
    Vibration.cancel();
    setCountdown(null);
  };

  const onSosPress = () => {
    if (recipientsForSos().length === 0) {
      Alert.alert("No Emergency Contacts", "Add at least one emergency contact, a local security contact set to receive SOS, or a community set to receive SOS.", [
        { text: "Cancel", style: "cancel" },
        { text: "Add Contacts", onPress: () => navigation.navigate("ContactsScreen") },
      ]);
      return;
    }
    ringAnim.setValue(0);
    setCountdown(SOS_COUNTDOWN_SECONDS);
    Vibration.vibrate(200);
    Animated.timing(ringAnim, { toValue: 1, duration: SOS_COUNTDOWN_SECONDS * 1000, easing: Easing.linear, useNativeDriver: false }).start();
    let left = SOS_COUNTDOWN_SECONDS;
    countdownTimer.current = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        stopCountdown();
        runSos();
      } else {
        Vibration.vibrate(120);
        setCountdown(left);
      }
    }, 1000);
  };

  const cancelSos = () => {
    stopCountdown();
    logSafetyEvent({ type: "sos_cancelled", at: Date.now() });
  };

  const sendSosNow = () => {
    stopCountdown();
    runSos();
  };

  const openDirections = (place: any) => {
    if (!currentCoords) {
      Alert.alert("Location needed", "We couldn't find your current location yet.");
      return;
    }
    navigation.navigate("EmergencyDirectionScreen", {
      userLat: currentCoords.lat, userLng: currentCoords.lng,
      destLat: place.lat, destLng: place.lng,
      destName: place.name, destAddress: place.address,
      destinationName: place.name, address: place.address,
    });
  };

  if (!fontsReady) {
    return (
      <YStack flex={1} backgroundColor={T.page}>
        <TabSafeArea><SkeletonSafety /></TabSafeArea>
      </YStack>
    );
  }

  // ---------------- SOS SENT SCREEN ----------------
  if (alertSent) {
    const delivered = sosSending || sosChannels.length > 0;
    return (
      <YStack flex={1} backgroundColor={T.page}>
        <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
        <TabSafeArea>
          <XStack alignItems="center" paddingHorizontal={18} paddingTop={Platform.OS === "android" ? 16 : 6} paddingBottom={6}>
            <BackButton onPress={() => setAlertSent(false)} style={{ marginLeft: 2 }} />
          </XStack>
          <ScrollView showsVerticalScrollIndicator contentContainerStyle={{ paddingBottom: 40, paddingHorizontal: 18 }}>
            <YStack alignItems="center" marginTop={10}>
              <YStack width={104} height={104} borderRadius={52} backgroundColor={delivered ? T.dangerSoft : T.soft} justifyContent="center" alignItems="center">
                <YStack width={76} height={76} borderRadius={38} backgroundColor={delivered ? T.danger : T.sub} justifyContent="center" alignItems="center">
                  <Siren size={36} color="#FFFFFF" weight="fill" />
                </YStack>
              </YStack>
              <TText fontFamily={F.b} fontSize={30} color={T.ink} textAlign="center" letterSpacing={-0.8} marginTop={18} lineHeight={36}>
                {sosSending ? "Sending SOS…" : delivered ? "SOS sent" : "Not delivered"}
              </TText>
              <TText fontFamily={F.r} fontSize={15} color={T.sub} textAlign="center" lineHeight={22} marginTop={6} paddingHorizontal={20}>
                {sosSending
                  ? "Alerting your contacts now. Keep the app open for a few seconds."
                  : delivered
                  ? `${sosRecipients.length} ${sosRecipients.length === 1 ? "person was" : "people were"} alerted via ${sosChannels.join(", ")}.`
                  : "No alert could be sent. Please call emergency services directly."}
              </TText>
            </YStack>

            <GlowCard style={{ marginTop: 22 }}>
              <StatRow items={[
                { label: "Connection", value: sosWasOnline ? "Online" : "Offline" },
                { label: "Alerted", value: String(sosRecipients.length) },
                { label: "Live location", value: sosLiveOn ? "On · 1 hr" : "Off", color: sosLiveOn ? T.danger : undefined },
              ]} />
            </GlowCard>

            {sosRecipients.length > 0 && !!sosMessage && (
              <>
                <Title size={18}>Message each person</Title>
                <YStack gap={10}>
                  {sosRecipients.map((c, i) => (
                    <XStack key={c.phone} backgroundColor={T.card} borderRadius={22} padding={10} alignItems="center" gap={10} {...T.shadow}>
                      <YStack width={42} height={42} borderRadius={21} backgroundColor={AVATAR_COLORS[i % AVATAR_COLORS.length]} justifyContent="center" alignItems="center">
                        <TText fontFamily={F.b} fontSize={16} color="#FFF">{c.name.charAt(0).toUpperCase()}</TText>
                      </YStack>
                      <YStack flex={1}>
                        <TText fontFamily={F.b} fontSize={15} color={T.ink} numberOfLines={1}>{c.name}</TText>
                        {sosTexted.includes(phoneKey(c.phone)) && <TText fontFamily={F.m} fontSize={12} color={T.accentText}>SMS sent</TText>}
                      </YStack>
                      <TouchableOpacity onPress={() => openWhatsApp(c.phone, sosMessage)}>
                        <Bubble size={40} bg="#25D366"><WhatsappLogo size={20} color="#FFF" weight="fill" /></Bubble>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={async () => { if (await SMS.isAvailableAsync()) SMS.sendSMSAsync([c.phone], sosMessage); }}>
                        <Bubble size={40} bg={T.soft}><ChatText size={19} color={T.ink} weight="fill" /></Bubble>
                      </TouchableOpacity>
                    </XStack>
                  ))}
                </YStack>
              </>
            )}

            <Title size={18}>Call for help</Title>
            <XStack gap={10}>
              <YStack flex={1}>
                <PillButton label={`Police ${settings.policeNumber}`} variant="soft" icon={<Shield size={18} color={T.ink} weight="fill" />} onPress={() => Linking.openURL(`tel:${settings.policeNumber}`).catch(() => {})} />
              </YStack>
              <YStack flex={1}>
                <PillButton label={`Ambulance ${settings.ambulanceNumber}`} variant="soft" icon={<FirstAidKit size={18} color={T.danger} weight="fill" />} onPress={() => Linking.openURL(`tel:${settings.ambulanceNumber}`).catch(() => {})} />
              </YStack>
            </XStack>

            <YStack marginTop={22} gap={10}>
              {sosLiveOn && (
                <PillButton label="I'm safe — stop sharing" variant="green" icon={<CheckCircle size={19} color="#FFF" weight="fill" />} onPress={async () => { await stopSosLiveSharing(); setSosLiveOn(false); }} />
              )}
              <PillButton label="Close" onPress={() => setAlertSent(false)} />
            </YStack>
          </ScrollView>
        </TabSafeArea>
      </YStack>
    );
  }

  // ---------------- Nearby help ----------------
  const NEARBY_CATEGORIES = [
    { key: "hospital", label: "Hospital", Icon: FirstAidKit, color: "#EF4444", list: nearbyHospitals },
    { key: "pharmacy", label: "Pharmacy", Icon: Pill, color: "#8B5CF6", list: nearbyPharmacies },
    { key: "police", label: "Police", Icon: Shield, color: "#3B82F6", list: nearbyPolice },
  ];

  const openEmergencyMap = (focus?: string) =>
    navigation.navigate("EmergencyMapScreen", { userLat: currentCoords?.lat, userLng: currentCoords?.lng, focus });

  const smsUsed = smsQuota.used > 0;
  const sosNames = recipientsForSos().map((r) => r.name.split(" ")[0]);
  const securityKey = localSecurity ? normalizePhone(localSecurity.phone) : "";
  const sosRecipientsPreview = recipientsForSos().map((r) => ({
    ...r,
    isSecurity: !!securityKey && normalizePhone(r.phone) === securityKey,
    short: r.name.split(" ")[0],
  }));

  return (
    <YStack flex={1} backgroundColor={T.page}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <TabSafeArea>
        <FreshHeader onMenu={() => toggleSidebar(true)} />

        <ScrollView
          showsVerticalScrollIndicator
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: TAB_BAR_SPACE + 14 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.accent} colors={[T.accent]} />}
        >
          {/* Where I am */}
          <XStack alignItems="center" gap={6} marginTop={8}>
            <MapPin size={14} color={T.accentText} weight="fill" />
            <TText flex={1} fontFamily={F.m} fontSize={13} color={T.sub} numberOfLines={1}>{currentLocation}</TText>
          </XStack>

          {/* Security settings */}
          <TouchableOpacity activeOpacity={0.88} onPress={() => navigation.navigate("SafetySettingsScreen")} style={{ marginTop: 10 }}>
            <XStack backgroundColor={T.card} borderRadius={22} borderWidth={1.5} borderColor={T.accent} paddingHorizontal={14} paddingVertical={11} alignItems="center" gap={12} {...T.shadow}>
              <Bubble size={44} bg={T.accentSoft}><GearSix size={23} color={T.accentText} weight="duotone" /></Bubble>
              <YStack flex={1}>
                <TText fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>Security Settings</TText>
                <TText fontFamily={F.r} fontSize={12.5} color={T.sub} numberOfLines={1}>Manage your safety and alert preferences</TText>
              </YStack>
              <CaretRight size={20} color={T.accentText} weight="bold" />
            </XStack>
          </TouchableOpacity>

          {/* Share your journey · SOS · Tools — round buttons, name underneath */}
          <XStack marginTop={14} alignItems="flex-start" justifyContent="space-around">
            <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("JourneyShareScreen", { isJourneyActive })} style={{ alignItems: "center", width: 96 }}>
              <YStack width={72} height={72} borderRadius={36} backgroundColor={T.card} justifyContent="center" alignItems="center" {...T.shadow}>
                <JourneyIcon size={36} color={T.accentText} playKey={focusTick} />
                {isJourneyActive && (
                  <XStack position="absolute" top={-4} right={-6} alignItems="center" gap={3} backgroundColor={T.accent} paddingHorizontal={6} paddingVertical={2} borderRadius={8}>
                    <YStack width={5} height={5} borderRadius={3} backgroundColor="#FFF" />
                    <TText fontFamily={F.b} fontSize={9} color="#FFF">LIVE</TText>
                  </XStack>
                )}
              </YStack>
              <TText fontFamily={F.b} fontSize={12.5} color={T.ink} textAlign="center" marginTop={8} lineHeight={15}>Share Your{"\n"}Journey</TText>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.85} onPress={onSosPress} style={{ alignItems: "center", width: 126 }}>
              <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
                <LinearGradient colors={["#F0545A", "#C8171F"]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }}
                  style={{ width: 104, height: 104, borderRadius: 52, alignItems: "center", justifyContent: "center", shadowColor: "#E5484D", shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
                  <Siren size={28} color="#FFFFFF" weight="regular" />
                  <TText fontFamily={F.b} fontSize={27} color="#FFFFFF" letterSpacing={1} marginTop={-2}>SOS</TText>
                </LinearGradient>
              </Animated.View>
              <TText fontFamily={F.m} fontSize={11.5} color={T.sub} textAlign="center" marginTop={8} lineHeight={15}>Tap for{"\n"}emergency alert</TText>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("SafetyToolsScreen")} style={{ alignItems: "center", width: 96 }}>
              <YStack width={72} height={72} borderRadius={36} backgroundColor={T.card} justifyContent="center" alignItems="center" {...T.shadow}>
                <ToolsIcon size={28} color={T.accentText} />
              </YStack>
              <TText fontFamily={F.b} fontSize={12.5} color={T.ink} textAlign="center" marginTop={8}>Tools</TText>
            </TouchableOpacity>
          </XStack>

          {/* Who gets my SOS · SMS left · live location */}
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("SafetySettingsScreen")} style={{ marginTop: 8 }}>
            <XStack alignItems="center" justifyContent="center" gap={8}>
              {sosRecipientsPreview.length > 0 ? (
                <>
                  <XStack>
                    {sosRecipientsPreview.slice(0, 3).map((r, i) => (
                      <YStack
                        key={r.phone} width={26} height={26} borderRadius={13} marginLeft={i === 0 ? 0 : -8}
                        backgroundColor={r.isSecurity ? T.primary : AVATAR_COLORS[i % AVATAR_COLORS.length]}
                        borderWidth={2} borderColor={T.page} justifyContent="center" alignItems="center"
                      >
                        {r.isSecurity ? <ShieldCheck size={12} color={T.onPrimary} weight="fill" /> : <TText fontFamily={F.b} fontSize={11} color="#FFF">{r.name.charAt(0).toUpperCase()}</TText>}
                      </YStack>
                    ))}
                  </XStack>
                  <TText fontFamily={F.r} fontSize={12} color={T.sub} numberOfLines={1}>
                    SOS goes to {sosRecipientsPreview.slice(0, 2).map((r) => r.short).join(", ")}{sosRecipientsPreview.length > 2 ? ` +${sosRecipientsPreview.length - 2}` : ""}
                  </TText>
                </>
              ) : (
                <XStack alignItems="center" gap={5} backgroundColor={T.soft} paddingHorizontal={12} height={30} borderRadius={15}>
                  <UserPlus size={13} color={T.ink} weight="bold" />
                  <TText fontFamily={F.m} fontSize={12} color={T.ink}>Add emergency contacts for SOS</TText>
                </XStack>
              )}
            </XStack>
          </TouchableOpacity>
          {smsUsed && (
            <XStack alignItems="center" justifyContent="center" gap={5} marginTop={6}>
              <ChatText size={13} color={smsQuota.remaining > 0 ? T.sub : T.danger} weight="fill" />
              <TText fontFamily={F.m} fontSize={12} color={smsQuota.remaining > 0 ? T.sub : T.danger}>{smsQuota.remaining}/{smsQuota.limit} SMS SOS left this month</TText>
            </XStack>
          )}
          {sosLiveOn && (
            <XStack marginTop={10} alignItems="center" justifyContent="space-between" backgroundColor={T.dangerSoft} borderRadius={18} height={44} paddingHorizontal={14}>
              <XStack alignItems="center" gap={8} flex={1}>
                <Broadcast size={16} color={T.danger} weight="fill" />
                <TText fontFamily={F.m} fontSize={12.5} color={T.ink} numberOfLines={1}>SOS live location is on</TText>
              </XStack>
              <TouchableOpacity onPress={async () => { await stopSosLiveSharing(); setSosLiveOn(false); }}>
                <TText fontFamily={F.b} fontSize={12.5} color={T.accentText}>I'm safe · Stop</TText>
              </TouchableOpacity>
            </XStack>
          )}

          {/* Green wave */}
          <Svg width={WAVE_W} height={WAVE_H} style={{ marginTop: 16 }}>
            <SvgPath d={`${WAVE_LINE} L ${WAVE_W} ${WAVE_H} L 0 ${WAVE_H} Z`} fill={T.accent} opacity={0.14} />
            <SvgPath d={WAVE_LINE} stroke={T.accent} strokeOpacity={0.45} strokeWidth={2.5} fill="none" />
          </Svg>

          {/* Nearby help */}
          <YStack marginTop={10} backgroundColor={T.card} borderRadius={26} borderWidth={1.5} borderColor={T.accent} padding={12} justifyContent="space-between" {...T.shadow}>
            <XStack alignItems="center" gap={10}>
              <YStack flex={1}>
                <TText fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>Nearby Help</TText>
                <TText fontFamily={F.r} fontSize={12} color={T.sub} numberOfLines={1}>The 3 closest places to you</TText>
              </YStack>
              <TouchableOpacity onPress={() => openEmergencyMap()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <YStack width={36} height={36} borderRadius={18} justifyContent="center" alignItems="center">
                  <GradientFill radius={18} />
                  <CaretRight size={18} color="#FFFFFF" weight="bold" />
                </YStack>
              </TouchableOpacity>
            </XStack>

            <TouchableOpacity activeOpacity={0.9} onPress={() => openEmergencyMap()} style={{ marginTop: 10, height: 180 }}>
              <YStack flex={1} borderRadius={18} overflow="hidden" backgroundColor={T.soft}>
                {currentCoords ? (
                  <MapView
                    style={{ ...StyleSheet.absoluteFill }}
                    initialRegion={{ latitude: currentCoords.lat, longitude: currentCoords.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
                    scrollEnabled={false} zoomEnabled={false} pitchEnabled={false} rotateEnabled={false} pointerEvents="none"
                  >
                    {NEARBY_CATEGORIES.map((cat) => cat.list[0] ? (
                      <Marker key={cat.key} coordinate={{ latitude: cat.list[0].lat, longitude: cat.list[0].lng }} pin={{ size: 22, color: cat.color, border: 2, icon: PIN_ICONS[cat.key] }}>
                        <YStack width={22} height={22} borderRadius={11} backgroundColor={cat.color} justifyContent="center" alignItems="center" borderWidth={2} borderColor="#FFF">
                          <cat.Icon size={11} color="#FFF" weight="fill" />
                        </YStack>
                      </Marker>
                    ) : null)}
                    {/* My position: a still green dot */}
                    {currentCoords && <UserPulseMarker coordinate={{ latitude: currentCoords.lat, longitude: currentCoords.lng }} />}
                  </MapView>
                ) : (
                  <YStack flex={1} justifyContent="center" alignItems="center">
                    <TText fontFamily={F.r} fontSize={13} color={T.sub}>Loading map…</TText>
                  </YStack>
                )}
              </YStack>
            </TouchableOpacity>

            {/* Hospital · Pharmacy · Police — fixed size so they never get squeezed */}
            <XStack gap={8} marginTop={10} flexShrink={0} alignItems="stretch">
              {NEARBY_CATEGORIES.map((cat) => {
                const p = cat.list[0];
                return (
                  <TouchableOpacity key={cat.key} style={{ flex: 1 }} activeOpacity={0.9} onPress={() => openEmergencyMap(cat.key)}>
                    <YStack height={112} backgroundColor={`${cat.color}10`} borderRadius={16} paddingHorizontal={9} paddingVertical={9} justifyContent="space-between">
                      <YStack>
                        <XStack alignItems="center" gap={5}>
                          <cat.Icon size={14} color={cat.color} weight="bold" />
                          <TText flex={1} fontFamily={F.b} fontSize={10} color={cat.color} letterSpacing={0.3} numberOfLines={1}>{cat.label.toUpperCase()}</TText>
                        </XStack>
                        <TText fontFamily={F.b} fontSize={12} color={T.ink} numberOfLines={2} marginTop={5} lineHeight={15}>
                          {nearbyLoading ? "Searching…" : p ? p.name : "None within 8 km"}
                        </TText>
                        {!!p && !nearbyLoading && <TText fontFamily={F.r} fontSize={10.5} color={T.sub} marginTop={2} numberOfLines={1}>{p.dist} km · ~{p.time} min</TText>}
                      </YStack>
                      {!!p && !nearbyLoading && (
                        <TouchableOpacity onPress={() => openDirections(p)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} >
                          <LinearGradient colors={DEEP_GREENS as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 14, height: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 }}>
                            <NavigationArrow size={12} color="#FFFFFF" weight="fill" />
                            <TText fontFamily={F.b} fontSize={12.5} color="#FFFFFF">Go</TText>
                          </LinearGradient>
                        </TouchableOpacity>
                      )}
                    </YStack>
                  </TouchableOpacity>
                );
              })}
            </XStack>
          </YStack>
        </ScrollView>
      </TabSafeArea>

      {/* ---------- SOS countdown ---------- */}
      <Modal visible={countdown !== null} animationType="fade" transparent={false} onRequestClose={cancelSos} statusBarTranslucent>
        <YStack flex={1} backgroundColor="#E5484D" alignItems="center" justifyContent="space-between" paddingTop={Platform.OS === "ios" ? 90 : 60} paddingBottom={Platform.OS === "ios" ? 50 : 30} paddingHorizontal={28}>
          <YStack alignItems="center">
            <TText fontFamily={F.b} fontSize={32} color="#FFFFFF" textAlign="center" letterSpacing={-0.8} lineHeight={38} marginBottom={8}>Sending an{"\n"}SOS alert</TText>
            <TText fontFamily={F.r} fontSize={15} color="rgba(255,255,255,0.9)" textAlign="center" lineHeight={22}>
              {sosNames.length > 0
                ? `Alerting ${sosNames.slice(0, 3).join(", ")}${sosNames.length > 3 ? ` +${sosNames.length - 3} more` : ""}${sosGroups.length ? ` (incl. ${sosGroups.map((g) => g.name).join(", ")})` : ""}`
                : "Alerting your emergency contacts"}
            </TText>
          </YStack>

          <YStack width={RING} height={RING} justifyContent="center" alignItems="center">
            <Svg width={RING} height={RING} style={{ position: "absolute" }}>
              <Circle cx={RING / 2} cy={RING / 2} r={RING_R} stroke="rgba(255,255,255,0.25)" strokeWidth={8} fill="none" />
              <AnimatedCircle cx={RING / 2} cy={RING / 2} r={RING_R} stroke="#FFFFFF" strokeWidth={8} fill="none" strokeDasharray={RING_C} strokeDashoffset={ringOffset} strokeLinecap="round" transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
            </Svg>
            <YStack width={RING - 44} height={RING - 44} borderRadius={(RING - 44) / 2} backgroundColor="rgba(255,255,255,0.14)" justifyContent="center" alignItems="center">
              <TText fontFamily={F.b} fontSize={70} color="#FFFFFF">{countdown ?? ""}</TText>
            </YStack>
          </YStack>

          <YStack width="100%" alignItems="center">
            <TText fontFamily={F.r} fontSize={14} color="rgba(255,255,255,0.9)" marginBottom={14}>Are you sure you need help?</TText>
            <TouchableOpacity onPress={cancelSos} style={{ width: "100%" }} activeOpacity={0.85}>
              <YStack backgroundColor="#FFFFFF" borderRadius={22} height={58} justifyContent="center" alignItems="center">
                <TText fontFamily={F.b} fontSize={17} color="#E5484D">Cancel</TText>
              </YStack>
            </TouchableOpacity>
            <TouchableOpacity onPress={sendSosNow} style={{ marginTop: 16 }}>
              <TText fontFamily={F.m} fontSize={14} color="#FFFFFF" textDecorationLine="underline">Send now</TText>
            </TouchableOpacity>
          </YStack>
        </YStack>
      </Modal>

      {isSidebarOpen && (
        <FreshSidebar anim={sidebarAnim} onClose={() => toggleSidebar(false)} navigation={navigation} fullName={fullName} avatar={displayAvatar} onLogout={handleLogoutPress} />
      )}
    </YStack>
  );
};

export default SafetyScreen;
