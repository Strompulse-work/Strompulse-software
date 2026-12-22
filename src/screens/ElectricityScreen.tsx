import "react-native-get-random-values";
import { v4 as uuidv4 } from "uuid";
import React, { useState, useEffect, useRef } from "react";
import {
  Platform, StatusBar, RefreshControl, View, Animated, Keyboard,
  TextInput, ActivityIndicator, Image, Dimensions,
  Modal, TouchableOpacity, ScrollView, Alert, Switch, KeyboardAvoidingView, Linking
} from "react-native";
import { ScrollBox } from "../components/ScrollList";
import ActionSheet, { SheetConfig } from "../components/community/ActionSheet";
import { SkeletonHome } from "../components/Skeleton";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import Svg, { Rect, Text as SvgText, Line } from "react-native-svg";
import TabSafeArea from "../components/TabSafeArea";
import { useTheme } from "../theme/ThemeContext";
import { F, useFreshFonts, useFresh, GREEN } from "../theme/fresh";
import { FreshHeader, Title, SeeAll, GlowCard, PillButton, Segmented, Pill, Radio, StatRow, Bubble, FreshSidebar } from "../components/fresh";
import {
  MapPin, CaretDown, CaretUp, CaretRight, House, SquaresFour, ChartBar, Lightning, LightningSlash, MagnifyingGlass, X, Clock, Trash,
  NotePencil, Plus, TrendUp, Question, CheckCircle, ArrowRight, UsersThree, NavigationArrow, PushPin,
  ArrowsOut, Buildings, GraduationCap, Bed,
  WhatsappLogo, EnvelopeSimple,
} from "phosphor-react-native";
import { useAllGridDevices, parseStromTimestamp, computeHistoryAnalytics, formatDurationShort } from "../hooks/useDeviceData";
import ZoneAnalytics from "../components/ZoneAnalytics";
import { GradientFill } from "../components/GreenGradient";
import { DEVICE_LOCATIONS, CITIES } from "../constants/gridLocations";
import CustomMapView from "../components/CustomMapView";
import AuthService from "../services/authService";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { notifyNotificationsChanged } from "../utils/notificationCenter";
import { homeDeviceIdFor, syncHomePowerSubscription } from "../utils/homePower";

const { height, width } = Dimensions.get("window");
// The Electricity tab fits on one screen: the map takes whatever room is left above the tab bar.
// Room kept at the bottom so nothing hides behind the floating tab bar.
const TAB_BAR_SPACE = Platform.OS === "ios" ? 118 : 106;
// On short screens the search-result card on the map uses a tighter layout
const COMPACT_RESULT_CARD = height < 800;
// A searched place further than this from every sensor is "out of Strompulse coverage"
const COVERAGE_KM = 3;
const STROMPULSE_WHATSAPP = "2348136334468";
const STROMPULSE_EMAIL = "strompulse.de@gmail.com";
const COMMUNITY_FILTERS: Array<{ key: "all" | "estate" | "campus" | "hostel"; label: string; icon: any }> = [
  { key: "all", label: "All", icon: SquaresFour },
  { key: "estate", label: "Estates", icon: Buildings },
  { key: "campus", label: "Campuses", icon: GraduationCap },
  { key: "hostel", label: "Hostels", icon: Bed },
];
const MAX_TRUSTED_GAP_MS = 4 * 60 * 60 * 1000;
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const GOOGLE_API_KEY = Platform.OS === "ios" ? "AIzaSyCeWigeIvMAGJ_X-qj8UqY6CoGTbzBSHfA" : "AIzaSyB76SNOlgP1dkPZXhlPPIU_650y45Cd1Mo";

const CITY_DATA: Record<string, { lat: number; lng: number; radius: number; latDelta: number; lngDelta: number; northEast: any; southWest: any }> = {
  Ibadan: { lat: 7.3775, lng: 3.9059, radius: 30000.0, latDelta: 0.15, lngDelta: 0.15, northEast: { latitude: 7.6, longitude: 4.15 }, southWest: { latitude: 7.15, longitude: 3.65 } },
  Lagos: { lat: 6.5244, lng: 3.3792, radius: 40000.0, latDelta: 0.3, lngDelta: 0.3, northEast: { latitude: 6.75, longitude: 3.65 }, southWest: { latitude: 6.35, longitude: 3.1 } },
  Abuja: { lat: 9.0765, lng: 7.3986, radius: 40000.0, latDelta: 0.3, lngDelta: 0.3, northEast: { latitude: 9.3, longitude: 7.6 }, southWest: { latitude: 8.8, longitude: 7.1 } },
};

// ---------------- helpers ----------------
const getDistanceFromLatLonInKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const isInsideCity = (lat: number, lng: number, city: string) => {
  const c = CITY_DATA[city];
  if (!c) return true;
  return lat >= c.southWest.latitude && lat <= c.northEast.latitude && lng >= c.southWest.longitude && lng <= c.northEast.longitude;
};

const placesHeaders = (fieldMask?: string) => {
  const headers: any = { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_API_KEY };
  if (fieldMask) headers["X-Goog-FieldMask"] = fieldMask;
  if (Platform.OS === "ios") headers["X-Ios-Bundle-Identifier"] = "com.strompulse.app";
  if (Platform.OS === "android") headers["X-Android-Package"] = "com.strompulse.app";
  return headers;
};

// Autocomplete strictly inside the selected city's bounding box
const cityAutocomplete = async (input: string, city: string, sessionToken?: string) => {
  const c = CITY_DATA[city] || CITY_DATA.Ibadan;
  const body: any = {
    input,
    includedRegionCodes: ["ng"],
    locationRestriction: {
      rectangle: {
        low: { latitude: c.southWest.latitude, longitude: c.southWest.longitude },
        high: { latitude: c.northEast.latitude, longitude: c.northEast.longitude },
      },
    },
  };
  if (sessionToken) body.sessionToken = sessionToken;
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", { method: "POST", headers: placesHeaders(), body: JSON.stringify(body) });
  const data = await res.json();
  if (data.error) {
    console.warn("[Places autocomplete]", data.error.status, data.error.message);
    return [];
  }
  return (data.suggestions || [])
    .filter((d: any) => d.placePrediction)
    .map((d: any) => ({
      id: d.placePrediction.placeId,
      title: d.placePrediction.structuredFormat?.mainText?.text || d.placePrediction.text.text,
      subtitle: d.placePrediction.structuredFormat?.secondaryText?.text || "",
      fullText: d.placePrediction.text.text,
    }));
};

// Streets & roads only (autocomplete otherwise ranks shops and landmarks above small streets)
const cityStreetAutocomplete = async (input: string, city: string, sessionToken?: string) => {
  const c = CITY_DATA[city] || CITY_DATA.Ibadan;
  const body: any = {
    input,
    includedRegionCodes: ["ng"],
    includedPrimaryTypes: ["route", "street_address", "premise", "neighborhood", "sublocality"],
    locationRestriction: {
      rectangle: {
        low: { latitude: c.southWest.latitude, longitude: c.southWest.longitude },
        high: { latitude: c.northEast.latitude, longitude: c.northEast.longitude },
      },
    },
  };
  if (sessionToken) body.sessionToken = sessionToken;
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", { method: "POST", headers: placesHeaders(), body: JSON.stringify(body) });
    const data = await res.json();
    if (data.error) return [];
    return (data.suggestions || [])
      .filter((d: any) => d.placePrediction)
      .map((d: any) => ({
        id: d.placePrediction.placeId,
        title: d.placePrediction.structuredFormat?.mainText?.text || d.placePrediction.text.text,
        subtitle: d.placePrediction.structuredFormat?.secondaryText?.text || "",
        fullText: d.placePrediction.text.text,
      }));
  } catch {
    return [];
  }
};

// Text search inside the city — finds small streets and roads autocomplete often misses,
// and already returns each place's location
const cityTextSearch = async (input: string, city: string) => {
  const c = CITY_DATA[city] || CITY_DATA.Ibadan;
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: placesHeaders("places.id,places.displayName,places.formattedAddress,places.location"),
      body: JSON.stringify({
        textQuery: `${input}, ${city}`,
        regionCode: "ng",
        pageSize: 10,
        locationRestriction: {
          rectangle: {
            low: { latitude: c.southWest.latitude, longitude: c.southWest.longitude },
            high: { latitude: c.northEast.latitude, longitude: c.northEast.longitude },
          },
        },
      }),
    });
    const data = await res.json();
    if (data.error) return [];
    return (data.places || []).filter((p: any) => p.location).map((p: any) => ({
      id: p.id,
      title: p.displayName?.text || p.formattedAddress,
      subtitle: p.formattedAddress || "",
      fullText: p.formattedAddress || p.displayName?.text,
      lat: p.location.latitude as number,
      lng: p.location.longitude as number,
    }));
  } catch {
    return [];
  }
};

/** Every street, road and place in the city that matches — streets first, no duplicates. */
const citySearch = async (input: string, city: string, sessionToken?: string) => {
  const [streets, general, text] = await Promise.all([
    cityStreetAutocomplete(input, city, sessionToken),
    cityAutocomplete(input, city, sessionToken).catch(() => []),
    cityTextSearch(input, city),
  ]);
  const seen = new Set<string>();
  const out: any[] = [];
  [...streets, ...text, ...general].forEach((r: any) => {
    const key = r.id || `${r.title}|${r.subtitle}`;
    const nameKey = `${String(r.title).toLowerCase()}|${String(r.subtitle).toLowerCase().split(",")[0]}`;
    if (seen.has(key) || seen.has(nameKey)) return;
    seen.add(key);
    seen.add(nameKey);
    out.push(r);
  });
  return out.slice(0, 15);
};

const fetchPlaceLocation = async (placeId: string, sessionToken?: string) => {
  const url = `https://places.googleapis.com/v1/places/${placeId}${sessionToken ? `?sessionToken=${sessionToken}` : ""}`;
  const res = await fetch(url, { headers: placesHeaders("location") });
  const data = await res.json();
  return data.location ? { lat: data.location.latitude as number, lng: data.location.longitude as number } : null;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const startOfIsoWeek = (d: Date) => {
  const s = startOfDay(d);
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() - ((s.getDay() + 6) % 7));
};
const getIsoWeek = (date: Date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { week: Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7), year: d.getUTCFullYear() };
};
const formatHourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

// Each history entry = one "power ON" session. The KEY is when power was restored.
// Fields inside the entry (last_seen / timestamp / durationSeconds) describe when that session ENDED
// and are updated by the device while it runs — they must never be used as the session start.
// (Using entry.timestamp as the start is what made 12am–noon drop to 0% later in the day.)
const SESSION_FALLBACK_MAX_MS = 24 * 60 * 60 * 1000;
const toMs = (v: any): number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v; // seconds or ms
  const d = parseStromTimestamp(String(v));
  return d ? d.getTime() : null;
};
const buildUpIntervalsFromHistory = (historyNode: any, isOnline: boolean, nowMs: number, lastSeenMs: number | null = null) => {
  if (!historyNode) return [];
  const sessions = Object.keys(historyNode)
    .map((key) => {
      const entry = historyNode[key];
      const obj = entry && typeof entry === "object" ? entry : {};
      const start = toMs(key) ?? toMs(obj.start) ?? toMs(obj.started_at) ?? toMs(obj.restored_at);
      if (start === null) return null;
      let end = toMs(obj.last_seen) ?? toMs(obj.ended_at) ?? toMs(obj.end);
      if (end === null && typeof obj.durationSeconds === "number") end = start + obj.durationSeconds * 1000;
      if (end === null) {
        const ts = toMs(obj.timestamp);
        if (ts !== null && ts > start) end = ts;
      }
      return { start, end: end !== null && end > start ? end : null };
    })
    .filter((s): s is { start: number; end: number | null } => !!s && !Number.isNaN(s.start))
    .sort((a, b) => a.start - b.start);

  const intervals: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < sessions.length; i++) {
    const { start, end: recordedEnd } = sessions[i];
    const nextStart = i < sessions.length - 1 ? sessions[i + 1].start : null;
    let end: number;
    if (nextStart === null) {
      // Latest session: still running if the device is online right now
      // Offline: it ended at the recorded end, or at the device's last heartbeat
      end = isOnline ? nowMs : recordedEnd ?? (lastSeenMs !== null && lastSeenMs > start ? lastSeenMs : start);
    } else if (recordedEnd !== null) {
      end = Math.min(recordedEnd, nextStart);
    } else {
      // No end recorded: assume power stayed on until the next restore (capped so one bad gap can't fill a whole day)
      end = Math.min(nextStart, start + SESSION_FALLBACK_MAX_MS);
    }
    end = Math.min(end, nowMs);
    if (end > start) intervals.push({ start, end });
  }
  return intervals;
};

const sumOverlapMs = (intervals: Array<{ start: number; end: number }>, rangeStart: number, rangeEnd: number) => {
  let total = 0;
  for (const iv of intervals) {
    const s = Math.max(iv.start, rangeStart);
    const e = Math.min(iv.end, rangeEnd);
    if (e > s) total += e - s;
  }
  return total;
};

const calculateIntervalUptime = (device: any, startMs: number, endMs: number, nowMs: number) => {
  if (startMs >= nowMs) return null;
  const clampedEnd = Math.min(endMs, nowMs);
  const durationMs = clampedEnd - startMs;
  if (durationMs <= 0) return null;
  const hasHistory = device?.history && Object.keys(device.history).length > 0;
  if (!hasHistory) return device?.isOnline ? 100 : 0;
  const intervals = buildUpIntervalsFromHistory(
    device.history, !!device.isOnline, nowMs,
    toMs(device.updated_at ?? device.lastSeen ?? device.realtime?.serverReceivedAt ?? device.realtime?.timestamp ?? null)
  );
  return Math.max(0, Math.min(100, Math.round((sumOverlapMs(intervals, startMs, clampedEnd) / durationMs) * 100)));
};

type Range = "Today" | "This Week" | "This Month";

const ElectricityScreen = ({ navigation }: any) => {
  const { isDarkMode } = useTheme();
  const T = useFresh();
  const fontsReady = useFreshFonts();

  // Home (your home + explore the map) · Communities (every Strompulse area in the city)
  const [activeTab, setActiveTab] = useState<"map" | "areas">("map");
  const [areaSearchQuery, setAreaSearchQuery] = useState("");
  const [communityFilter, setCommunityFilter] = useState<"all" | "estate" | "campus" | "hostel">("all");
  const [isFullMapVisible, setIsFullMapVisible] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  // Goes up every time the tab is opened → replays the 5-second animations
  const [focusCount, setFocusCount] = useState(0);
  useFocusEffect(React.useCallback(() => { setFocusCount((n) => n + 1); }, []));
  const scrollRef = useRef<ScrollView>(null);
  const [deviceSheet, setDeviceSheet] = useState<SheetConfig>(null);
  const searchYRef = useRef(0);
  const mapTabYRef = useRef(0);
  const [selectedCity, setSelectedCity] = useState("Ibadan");
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [mapRegion, setMapRegion] = useState<any>(null);

  const [mapSearchQuery, setMapSearchQuery] = useState("");
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedSearchItem, setSelectedSearchItem] = useState<any | null>(null);
  const [isMapSearchFocused, setIsMapSearchFocused] = useState(false);

  const [isCityDropdownOpen, setIsCityDropdownOpen] = useState(false);
  const [defaultLocation, setDefaultLocation] = useState<any | null>(null);
  const [recentMapSearch, setRecentMapSearch] = useState<any | null>(null);

  const [isLocModalVisible, setIsLocModalVisible] = useState(false);
  const [homeModalTab, setHomeModalTab] = useState<"analytics" | "address">("analytics");

  const [locSearchQuery, setLocSearchQuery] = useState("");
  const [locSearchResults, setLocSearchResults] = useState<any[]>([]);
  const [isLocSearching, setIsLocSearching] = useState(false);
  const [selectedLocResult, setSelectedLocResult] = useState<any>(null);
  const [isSavingLoc, setIsSavingLoc] = useState(false);

  const [apiSearchResults, setApiSearchResults] = useState<any[]>([]);
  const [isSearchingApi, setIsSearchingApi] = useState(false);
  const [sessionToken, setSessionToken] = useState(uuidv4());

  const [isConnected, setIsConnected] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [user, setUser] = useState<any>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const sidebarAnim = useRef(new Animated.Value(width)).current;
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [localName, setLocalName] = useState<string | null>(null);

  useEffect(() => {
    const c = CITY_DATA[selectedCity] || CITY_DATA.Ibadan;
    setMapRegion({ latitude: c.lat, longitude: c.lng, latitudeDelta: c.latDelta, longitudeDelta: c.lngDelta });
    setMapSearchQuery("");
    setSelectedAreaId(null);
    setSelectedSearchItem(null);
  }, [selectedCity]);

  // 30s tick is enough for live status/charts and keeps the screen smooth
  useEffect(() => { const t = setInterval(() => setCurrentTime(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => setIsConnected(!!state.isConnected && state.isInternetReachable !== false));
    return () => unsubscribe();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      (async () => {
        try {
          const session = await AuthService.getCurrentSession();
          if (session) setUser(session.user);
          setLocalAvatar(await AsyncStorage.getItem("global_avatar"));
          setLocalName(await AsyncStorage.getItem("global_name"));
          const savedLoc = await AsyncStorage.getItem("strompulse_default_location");
          if (savedLoc) setDefaultLocation(JSON.parse(savedLoc));
          const savedRecent = await AsyncStorage.getItem("strompulse_recent_map_search");
          if (savedRecent) setRecentMapSearch(JSON.parse(savedRecent));
        } catch (e) {}
      })();
    }, [])
  );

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

  const { devices, loading: devicesLoading } = useAllGridDevices();

  const getNearestNode = (lat: number, lng: number, nodes: any[]) => {
    if (!nodes || nodes.length === 0) return null;
    let nearest = nodes[0];
    let min = Infinity;
    nodes.forEach((n) => { const d = getDistanceFromLatLonInKm(lat, lng, n.lat, n.lng); if (d < min) { min = d; nearest = n; } });
    return nearest;
  };

  const gridItems = Object.keys(DEVICE_LOCATIONS).map((id) => {
    const liveDevice = devices.find((d) => d.id === id || d.id?.toUpperCase() === id.toUpperCase());
    const meta: any = (DEVICE_LOCATIONS as any)[id];
    const connectionState = liveDevice ? liveDevice.connectionState || (liveDevice.isOnline ? "online" : "offline") : "offline";
    let isOnline = connectionState === "online";
    let isChecking = connectionState === "checking";
    if (!isConnected) { isOnline = false; isChecking = true; }
    const realUptime = liveDevice?.uptime !== undefined ? liveDevice.uptime : isOnline ? 100 : 0;
    const outOfCoverage = !liveDevice;
    const isPartial = isOnline && realUptime > 0 && realUptime < 100;
    let finalStatusText = outOfCoverage ? "Out of Coverage" : isChecking ? "Checking Status" : isOnline ? "Presently Stable" : "Power Outage";
    if (isPartial && isConnected) finalStatusText = "Partial Stability";
    if (!isConnected) finalStatusText = "Checking Status";
    return {
      id, name: meta.name, type: meta.type, lat: meta.lat, lng: meta.lng, roads: meta.roads || [], city: meta.city || "Ibadan",
      isOnline, isChecking, connectionState: isConnected ? connectionState : "checking", uptime: realUptime,
      outOfCoverage, isPartial, finalStatusText, history: liveDevice?.history, fullDeviceData: liveDevice,
    };
  });
  const cityGridItems = gridItems.filter((g) => g.city === selectedCity);

  let defaultLocStatus: any = null;
  if (defaultLocation && gridItems.length > 0) {
    // Same rule as the power alerts (utils/homePower): the chosen area, or the nearest one if it isn't listed
    const homeId = homeDeviceIdFor(defaultLocation);
    defaultLocStatus = gridItems.find((g) => g.id === homeId) || null;
  }
  const homeDevice = defaultLocStatus?.fullDeviceData || null;

  // ---------- home address ----------
  const saveDefaultLocation = async () => {
    if (!selectedLocResult) return;
    setIsSavingLoc(true);
    try {
      let toSave = { ...selectedLocResult, city: selectedCity };
      if (selectedLocResult.isGooglePlace && toSave.lat && toSave.lng && !isInsideCity(toSave.lat, toSave.lng, selectedCity)) {
        Alert.alert("Outside coverage", `Please choose an address inside ${selectedCity}.`);
        return;
      }
      if (selectedLocResult.isGooglePlace && (!toSave.lat || !toSave.lng)) {
        const loc = await fetchPlaceLocation(selectedLocResult.id);
        if (!loc) { Alert.alert("Couldn't get address", "Please try another address."); return; }
        if (!isInsideCity(loc.lat, loc.lng, selectedCity)) { Alert.alert("Outside coverage", `Please choose an address inside ${selectedCity}.`); return; }
        toSave = { ...toSave, lat: loc.lat, lng: loc.lng };
      }
      setDefaultLocation(toSave);
      await AsyncStorage.setItem("strompulse_default_location", JSON.stringify(toSave));
      // Electricity notifications (in-app and push) follow the home address
      notifyNotificationsChanged();
      syncHomePowerSubscription(toSave);
      setLocSearchQuery("");
      setLocSearchResults([]);
      setSelectedLocResult(null);
      setHomeModalTab("analytics");
      if (!defaultLocation) setIsLocModalVisible(false);
    } catch (e) {
      Alert.alert("Error", "Couldn't save your home address. Please try again.");
    } finally {
      setIsSavingLoc(false);
    }
  };

  // "Pin as home" on the search result card: the searched place becomes the home address
  const pinSearchAsHome = async () => {
    if (!selectedSearchItem) return;
    const it = selectedSearchItem;
    const isArea = !it.isGooglePlace && !it.isStreet && !!(DEVICE_LOCATIONS as any)[it.id];
    const toSave = isArea
      ? { id: it.id, name: it.displayTitle, lat: it.lat, lng: it.lng, isCustom: false, city: selectedCity }
      : {
          id: it.isGooglePlace ? it.id : `street-${it.id}-${it.displayTitle}`,
          name: it.subtitle ? `${it.displayTitle}, ${it.subtitle}` : `${it.displayTitle}, ${selectedCity}`,
          title: it.displayTitle, subtitle: it.subtitle || "",
          lat: it.lat, lng: it.lng, isCustom: true, isGooglePlace: !!it.isGooglePlace, city: selectedCity,
        };
    if (typeof toSave.lat !== "number" || typeof toSave.lng !== "number") {
      Alert.alert("Couldn't pin this place", "We couldn't find its exact location. Try another search.");
      return;
    }
    setIsSavingLoc(true);
    try {
      setDefaultLocation(toSave);
      await AsyncStorage.setItem("strompulse_default_location", JSON.stringify(toSave));
      notifyNotificationsChanged();
      syncHomePowerSubscription(toSave);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } catch {
      Alert.alert("Error", "Couldn't save your home address. Please try again.");
    } finally {
      setIsSavingLoc(false);
    }
  };

  // Change Home Address search (Google, restricted to city)
  useEffect(() => {
    const t = setTimeout(async () => {
      const q = locSearchQuery.trim();
      if (q.length > 2) {
        setIsLocSearching(true);
        try {
          const results = await citySearch(q, selectedCity);
          setLocSearchResults(results.map((r: any) => ({ id: r.id, name: r.fullText, title: r.title, subtitle: r.subtitle, lat: r.lat, lng: r.lng, isGooglePlace: true, isCustom: true })));
        } catch { setLocSearchResults([]); } finally { setIsLocSearching(false); }
      } else setLocSearchResults([]);
    }, 400);
    return () => clearTimeout(t);
  }, [locSearchQuery, selectedCity]);

  // ---------- map search ----------
  useEffect(() => {
    const t = setTimeout(async () => {
      const q = mapSearchQuery.trim();
      if (q.length > 2 && !selectedSearchItem) {
        setIsSearchingApi(true);
        try {
          const results = await citySearch(q, selectedCity, sessionToken);
          setApiSearchResults(results.map((r: any) => ({ id: r.id, displayTitle: r.title, subtitle: r.subtitle, lat: r.lat, lng: r.lng, isGooglePlace: true, finalStatusText: r.subtitle || `Street in ${selectedCity}` })));
        } catch { setApiSearchResults([]); } finally { setIsSearchingApi(false); }
      } else setApiSearchResults([]);
    }, 400);
    return () => clearTimeout(t);
  }, [mapSearchQuery, selectedCity]);

  const handleSelectSearchResult = async (item: any) => {
    Keyboard.dismiss();
    setIsMapSearchFocused(false);
    setMapSearchQuery(item.displayTitle);

    let lat = item.lat, lng = item.lng;
    let areaId = item.isGooglePlace ? null : item.id;

    if (item.isGooglePlace && (!lat || !lng)) {
      try {
        const loc = await fetchPlaceLocation(item.id, sessionToken);
        if (loc) { lat = loc.lat; lng = loc.lng; }
      } catch (e) {} finally { setSessionToken(uuidv4()); }
    }
    // Too far from every sensor (or outside the city) → "Out of Strompulse coverage" with
    // Message Strompulse / Send email to request a device
    let outOfCoverage = !!(lat && lng && !isInsideCity(lat, lng, selectedCity));
    if (lat && lng && !areaId && !outOfCoverage) {
      const nearest = getNearestNode(lat, lng, cityGridItems);
      if (!nearest || getDistanceFromLatLonInKm(lat, lng, nearest.lat, nearest.lng) > COVERAGE_KM) outOfCoverage = true;
      else areaId = nearest.id;
    }
    if (!lat || !lng) { if (!areaId) outOfCoverage = true; }
    setSelectedAreaId(outOfCoverage ? null : areaId);
    const chosen = { ...item, lat, lng, outOfCoverage, finalStatusText: outOfCoverage ? "Out of Strompulse coverage" : item.finalStatusText };
    setSelectedSearchItem(chosen);
    // Privacy: never zoom to the searched place. The map stays on the city view and a large
    // status card covers it, so device locations and coverage circles are never revealed.
    resetCityRegion();
    setRecentMapSearch(chosen);
    AsyncStorage.setItem("strompulse_recent_map_search", JSON.stringify(chosen));
  };

  const resetCityRegion = () => {
    const c = CITY_DATA[selectedCity] || CITY_DATA.Ibadan;
    setMapRegion({ latitude: c.lat, longitude: c.lng, latitudeDelta: c.latDelta, longitudeDelta: c.lngDelta });
  };

  const clearMapSearch = () => {
    resetCityRegion();
    setMapSearchQuery("");
    setSelectedAreaId(null);
    setSelectedSearchItem(null);
    setApiSearchResults([]);
  };

  const combinedSearchResults: any[] = [];
  if (mapSearchQuery.trim().length > 0 && !selectedSearchItem) {
    const q = mapSearchQuery.toLowerCase().trim();
    const seen = new Set<string>();
    cityGridItems.forEach((item) => {
      if (item.name.toLowerCase().includes(q) && !seen.has(`a-${item.id}`)) { seen.add(`a-${item.id}`); combinedSearchResults.push({ ...item, displayTitle: item.name, isStreet: false }); }
      item.roads.forEach((road: string) => {
        if (road.toLowerCase().includes(q) && !seen.has(`r-${road}`)) { seen.add(`r-${road}`); combinedSearchResults.push({ ...item, displayTitle: road, isStreet: true }); }
      });
    });
    apiSearchResults.forEach((r) => combinedSearchResults.push(r));
  }

  // Power status is live already; pulling down re-reads my home and the time, then the spinner stops
  const onRefresh = async () => {
    setRefreshing(true);
    setCurrentTime(Date.now());
    setTimeout(() => setRefreshing(false), 1200);
  };

  if (!fontsReady || (devicesLoading && devices.length === 0)) {
    return (
      <YStack flex={1} backgroundColor={T.page}>
        <TabSafeArea><SkeletonHome /></TabSafeArea>
      </YStack>
    );
  }

  const selectedAreaData = selectedAreaId ? gridItems.find((i) => i.id === selectedAreaId) : null;
  // While a search result is shown, the card covers the map and coverage/markers are hidden
  const searchCardVisible = !!selectedSearchItem && (!!selectedAreaData || !!selectedSearchItem.outOfCoverage);
  const showSearchDropdown = isMapSearchFocused && !selectedSearchItem && (mapSearchQuery.length > 0 || !!recentMapSearch);

  const statusColor = (item: any) => item?.isChecking ? T.warn : item?.outOfCoverage ? T.sub : item?.isPartial ? T.warn : item?.isOnline ? T.accent : T.danger;
  const homeColor = defaultLocStatus ? statusColor(defaultLocStatus) : T.accent;
  // Soft wash of the status colour for the home card background
  const homeTint = `${homeColor}${isDarkMode ? "26" : "1F"}`;

  // ---------- home numbers: Today · Streak · Status ----------
  const nowMs = currentTime;
  const homeToday = homeDevice ? calculateIntervalUptime(homeDevice, startOfDay(new Date(nowMs)).getTime(), nowMs + 1, nowMs) : null;
  const homeStreakMs = homeDevice ? computeHistoryAnalytics(homeDevice.history, "Today", !!defaultLocStatus?.isOnline).currentStreakMs : null;
  const homeStreak = homeStreakMs !== null && homeStreakMs !== undefined ? formatDurationShort(homeStreakMs) : "—";
  const homeStatus = !defaultLocStatus ? "—" : defaultLocStatus.isChecking ? "Checking" : defaultLocStatus.outOfCoverage ? "N/A" : defaultLocStatus.isOnline ? "Power on" : "Power off";
  const homeStatusColor = homeColor === T.accent ? T.accentText : homeColor;

  // Is the searched place already my home?
  const searchIsHome = !!selectedSearchItem && !!defaultLocation && (
    defaultLocation.id === selectedSearchItem.id ||
    (typeof defaultLocation.lat === "number" && Math.abs(defaultLocation.lat - selectedSearchItem.lat) < 1e-5 && Math.abs(defaultLocation.lng - selectedSearchItem.lng) < 1e-5)
  );

  const openHomeAnalytics = () => { setHomeModalTab("analytics"); setIsLocModalVisible(true); };

  // ---------- out of coverage (place too far from any area we cover, or outside the city) ----------
  const coverageText = (place: string) =>
    `Hello Strompulse, I'd like to see live electricity status for my area: ${place}, ${selectedCity}. Please can you add it?`;
  const messageStrompulse = (place: string) => {
    const text = encodeURIComponent(coverageText(place));
    Linking.openURL(`whatsapp://send?phone=${STROMPULSE_WHATSAPP}&text=${text}`)
      .catch(() => Linking.openURL(`https://wa.me/${STROMPULSE_WHATSAPP}?text=${text}`))
      .catch(() => {});
  };
  const emailStrompulse = (place: string) =>
    Linking.openURL(`mailto:${STROMPULSE_EMAIL}?subject=${encodeURIComponent(`Please add my area: ${place}`)}&body=${encodeURIComponent(coverageText(place))}`).catch(() =>
      Alert.alert("No email app", `Email us at ${STROMPULSE_EMAIL}`)
    );
  // ---------- request a personal device (for your own home or shop) ----------
  const DEVICE_REQUEST = "Hello Strompulse,\n\nI want to request a personal Strompulse device. Please guide me through the process.\n\nThank you.";
  const askForDevice = () => setDeviceSheet({
    title: "Request a personal device",
    subtitle: "How would you like to send your request?",
    options: [
      {
        label: "Email", icon: "mail", hint: STROMPULSE_EMAIL,
        onPress: () => {
          Linking.openURL(`mailto:${STROMPULSE_EMAIL}?subject=${encodeURIComponent("Personal device request")}&body=${encodeURIComponent(DEVICE_REQUEST)}`)
            .catch(() => Alert.alert("No email app", `Email us at ${STROMPULSE_EMAIL}`));
        },
      },
      {
        label: "WhatsApp", icon: "message-circle", hint: "Chat with Strompulse",
        onPress: () => {
          const text = encodeURIComponent(DEVICE_REQUEST);
          Linking.openURL(`whatsapp://send?phone=${STROMPULSE_WHATSAPP}&text=${text}`)
            .catch(() => Linking.openURL(`https://wa.me/${STROMPULSE_WHATSAPP}?text=${text}`))
            .catch(() => Alert.alert("WhatsApp not found", `Email us at ${STROMPULSE_EMAIL} instead.`));
        },
      },
    ],
  });

  const CoverageCard = ({ place, compact }: { place: string; compact?: boolean }) => (
    <YStack alignItems="center" paddingHorizontal={16} paddingVertical={compact ? 12 : 16}>
      <Bubble size={compact ? 38 : 44} bg={T.accentSoft}><MapPin size={compact ? 18 : 21} color={T.accentText} weight="fill" /></Bubble>
      <TText marginTop={8} fontFamily={F.b} fontSize={15} color={T.ink} textAlign="center">Out of Strompulse coverage</TText>
      <TText marginTop={3} fontFamily={F.r} fontSize={12.5} color={T.sub} textAlign="center" lineHeight={17}>
        Message or email Strompulse and ask us to add your area.
      </TText>
      <XStack marginTop={12} gap={8} justifyContent="center">
        <TouchableOpacity activeOpacity={0.85} onPress={() => messageStrompulse(place)}>
          <XStack height={36} paddingHorizontal={14} borderRadius={18} alignItems="center" gap={6} overflow="hidden">
            <GradientFill radius={18} />
            <WhatsappLogo size={15} color="#FFFFFF" weight="fill" />
            <TText fontFamily={F.b} fontSize={12.5} color="#FFFFFF">Message Strompulse</TText>
          </XStack>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.85} onPress={() => emailStrompulse(place)}>
          <XStack height={36} paddingHorizontal={14} borderRadius={18} alignItems="center" gap={6} borderWidth={1.2} borderColor={T.accent} backgroundColor={T.card}>
            <EnvelopeSimple size={15} color={T.accentText} weight="bold" />
            <TText fontFamily={F.b} fontSize={12.5} color={T.accentText}>Send email</TText>
          </XStack>
        </TouchableOpacity>
      </XStack>
    </YStack>
  );

  const mapMarkers = cityGridItems.map((item) => ({ id: item.id, title: item.name, connectionState: item.connectionState, latitude: item.lat, longitude: item.lng }));
  const openZone = (id: string) => {
    const tapped = gridItems.find((i) => i.id === id);
    if (tapped) navigation.navigate("CommunityZonesScreen", { areaId: tapped.id, areaName: tapped.name, isOnline: tapped.isOnline, uptime: tapped.uptime });
  };

  // Communities list: All · Estates · Campuses · Hostels
  const communityList = cityGridItems
    .filter((i) => communityFilter === "all" || i.type === communityFilter)
    .filter((i) => i.name.toLowerCase().includes(areaSearchQuery.toLowerCase().trim()));

  return (
    <YStack flex={1} backgroundColor={T.page}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />

      <TabSafeArea>
        <FreshHeader onMenu={() => toggleSidebar(true)} />

        {/* City and tabs stay put. Home scrolls under them; the communities box scrolls inside itself. */}
        <YStack flex={1} paddingHorizontal={18} paddingBottom={activeTab === "map" ? 0 : TAB_BAR_SPACE}>
          {/* City — outlined box with "SELECT YOUR CITY" sitting on the border (hidden while searching) */}
          {!isMapSearchFocused && (
            <YStack zIndex={10000} marginTop={12}>
              <TouchableOpacity activeOpacity={0.85} onPress={() => setIsCityDropdownOpen(!isCityDropdownOpen)}>
                <XStack borderWidth={1.5} borderColor={T.accent} borderRadius={18} height={52} paddingHorizontal={16} alignItems="center" gap={10} backgroundColor={T.card}>
                  <MapPin size={19} color={T.accentText} weight="regular" />
                  <TText flex={1} fontFamily={F.m} fontSize={16.5} color={T.ink}>{selectedCity}</TText>
                  <Bubble size={28} bg={T.accentSoft}>{isCityDropdownOpen ? <CaretUp size={13} color={T.accentText} weight="bold" /> : <CaretDown size={13} color={T.accentText} weight="bold" />}</Bubble>
                </XStack>
                <YStack position="absolute" top={-9} left={14} paddingHorizontal={6} backgroundColor={T.page}>
                  <TText fontFamily={F.m} fontSize={11} color={T.ink} letterSpacing={0.6}>SELECT YOUR CITY</TText>
                </YStack>
              </TouchableOpacity>
              {isCityDropdownOpen && (
                <YStack position="absolute" top={60} left={0} right={0} backgroundColor={T.card} borderRadius={20} paddingHorizontal={16} zIndex={10001} {...T.shadow} borderWidth={1} borderColor={T.line}>
                  {CITIES.map((city: any, idx: number) => {
                    const on = selectedCity === city.name;
                    return (
                      <TouchableOpacity key={idx} disabled={!city.available} onPress={() => { setSelectedCity(city.name); setIsCityDropdownOpen(false); }}>
                        <XStack alignItems="center" gap={12} paddingVertical={14} borderTopWidth={idx ? 1 : 0} borderTopColor={T.line} opacity={city.available ? 1 : 0.5}>
                          <Radio on={on} />
                          <TText flex={1} fontFamily={on ? F.b : F.m} fontSize={15} color={T.ink}>{city.name}</TText>
                          {!city.available && <TText fontFamily={F.r} fontSize={12} color={T.sub}>Coming soon</TText>}
                        </XStack>
                      </TouchableOpacity>
                    );
                  })}
                </YStack>
              )}
            </YStack>
          )}

          {/* Tabs */}
          <YStack marginTop={12}>
            <Segmented
              value={activeTab}
              onChange={(k) => { setActiveTab(k); Keyboard.dismiss(); }}
              options={[
                { key: "map", label: "Home", icon: (on) => <House size={16} color={on ? "#FFF" : T.sub} weight={on ? "fill" : "bold"} /> },
                { key: "areas", label: "Communities", icon: (on) => <UsersThree size={16} color={on ? "#FFF" : T.sub} weight={on ? "fill" : "bold"} /> },
              ]}
            />
          </YStack>

          {activeTab === "map" && (
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1, marginHorizontal: -18, marginTop: 4, zIndex: 9000 }}
              contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 18, paddingBottom: TAB_BAR_SPACE + 10 }}
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              // Pull down → spinning refresh icon, like the other tabs
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
            >
              {/* Home — colour follows the power status. Tap anywhere → analytics; the pen → change address. */}
              {!isMapSearchFocused && (
                <>
                  <TText marginTop={10} marginBottom={16} fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>Your home address</TText>
                  <YStack>
                  {defaultLocation ? (
                    <TouchableOpacity activeOpacity={0.9} onPress={openHomeAnalytics}>
                      <GlowCard padding={14} radius={26} colors={[T.card, homeTint]} style={{ borderWidth: 1.5, borderColor: homeColor }}>
                        <XStack alignItems="center" gap={12}>
                          <View style={{ width: 52, height: 52 }}>
                            <YStack width={52} height={52} borderRadius={26} backgroundColor={homeColor} justifyContent="center" alignItems="center">
                              {defaultLocStatus?.isChecking ? <ActivityIndicator color="#FFF" /> : defaultLocStatus?.isOnline ? <Lightning size={25} color="#FFF" weight="fill" /> : <LightningSlash size={25} color="#FFF" weight="fill" />}
                            </YStack>
                          </View>
                          <YStack flex={1}>
                            <TText fontFamily={F.b} fontSize={17} color={T.ink} letterSpacing={-0.3}>Home</TText>
                            <TText fontFamily={F.r} fontSize={12.5} color={T.sub} numberOfLines={1}>{defaultLocation.name}</TText>
                          </YStack>
                          <XStack alignItems="center" gap={4} alignSelf="flex-start">
                            <TText fontFamily={F.b} fontSize={13} color={T.accentText}>Analytics</TText>
                            <ArrowRight size={13} color={T.accentText} weight="bold" />
                          </XStack>
                        </XStack>
                        <XStack alignItems="flex-end" justifyContent="space-between" marginTop={12}>
                          <StatRow items={[
                            { label: "Today", value: homeToday !== null ? `${homeToday}%` : "—" },
                            { label: "Streak", value: homeStreak },
                            { label: "Status", value: homeStatus, color: homeStatusColor },
                          ]} />
                          <TouchableOpacity onPress={() => { setHomeModalTab("address"); setIsLocModalVisible(true); }} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}>
                            <NotePencil size={24} color={T.ink} weight="fill" />
                          </TouchableOpacity>
                        </XStack>
                      </GlowCard>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity activeOpacity={0.85} onPress={() => { setHomeModalTab("address"); setIsLocModalVisible(true); }}>
                      <XStack height={64} borderRadius={22} borderWidth={1.5} borderColor={T.accent} backgroundColor={T.card} alignItems="center" justifyContent="center" gap={10}>
                        <Plus size={21} color={T.ink} weight="bold" />
                        <TText fontFamily={F.m} fontSize={14.5} color={T.ink}>Add your home address</TText>
                      </XStack>
                    </TouchableOpacity>
                  )}
                    {/* Sits on the card's border, like "SELECT YOUR CITY" */}
                    <YStack position="absolute" top={-8} left={18} paddingHorizontal={7} borderRadius={5} backgroundColor={T.page} zIndex={5} pointerEvents="none" style={{ elevation: 5, shadowColor: "transparent" }}>
                      <TText fontFamily={F.m} fontSize={11} color={T.ink} letterSpacing={0.6}>LIVE ELECTRICITY STATUS</TText>
                    </YStack>
                  </YStack>

                  {/* Explore other areas */}
                  <XStack alignItems="center" gap={8} marginTop={16} marginBottom={10}>
                    <NavigationArrow size={18} color={T.accentText} weight="regular" />
                    <TText fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>Explore other areas</TText>
                    <YStack flex={1} height={1} backgroundColor={T.line} marginLeft={6} />
                  </XStack>
                </>
              )}

              {/* Search + map fill the rest of the screen (the page scrolls when there isn't room) */}
              <YStack flexGrow={1} marginTop={isMapSearchFocused ? 12 : 0}>
                <XStack backgroundColor={T.card} borderRadius={22} paddingHorizontal={16} height={48} alignItems="center" borderWidth={1.5} borderColor={isMapSearchFocused ? T.accent : T.line} {...T.shadow}>
                  <MagnifyingGlass size={18} color={isMapSearchFocused ? T.accentText : T.sub} weight="bold" />
                  <TextInput
                    ref={searchInputRef}
                    placeholder={`Search streets & areas in ${selectedCity}`}
                    placeholderTextColor={T.sub}
                    style={{ flex: 1, marginLeft: 10, fontSize: 15, fontFamily: F.r, color: T.ink, paddingVertical: 0 }}
                    value={mapSearchQuery}
                    onFocus={() => setIsMapSearchFocused(true)}
                    onBlur={() => setTimeout(() => setIsMapSearchFocused(false), 150)}
                    onChangeText={(t) => { setMapSearchQuery(t); setSelectedSearchItem(null); setSelectedAreaId(null); setIsMapSearchFocused(true); }}
                    returnKeyType="search"
                  />
                  {isSearchingApi && <ActivityIndicator size="small" color={T.accent} style={{ marginRight: 8 }} />}
                  {(mapSearchQuery.length > 0 || isMapSearchFocused) && (
                    <TouchableOpacity onPress={() => { clearMapSearch(); Keyboard.dismiss(); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Bubble size={26} bg={T.soft}><X size={13} color={T.ink} weight="bold" /></Bubble>
                    </TouchableOpacity>
                  )}
                </XStack>

                {/* Live map — double-tap it (or the expand button) to see the whole city full screen */}
                <YStack flexGrow={1} height={260} marginTop={10} borderRadius={26} overflow="hidden" backgroundColor={T.card} {...T.shadow}>
                  <CustomMapView
                    showCoverage={!searchCardVisible}
                    region={mapRegion}
                    minZoomLevel={10}
                    zoomEnabled={false}
                    scrollEnabled={true}
                    mapBoundaries={CITY_DATA[selectedCity]}
                    markers={searchCardVisible ? [] : mapMarkers}
                    onMarkerPress={openZone}
                    onDoublePress={() => setIsFullMapVisible(true)}
                    showLocateButton={!searchCardVisible}
                    pulseKey={focusCount}
                  />
                  {!searchCardVisible && (
                    <TouchableOpacity onPress={() => setIsFullMapVisible(true)} activeOpacity={0.85} style={{ position: "absolute", top: 10, right: 10 }}>
                      <Bubble size={36} bg={isDarkMode ? "rgba(18,26,22,0.92)" : "#FFFFFF"}><ArrowsOut size={17} color={T.accentText} weight="bold" /></Bubble>
                    </TouchableOpacity>
                  )}

                  {searchCardVisible && selectedSearchItem && (selectedSearchItem.outOfCoverage || !selectedAreaData) && (
                    <YStack position="absolute" top={10} left={10} right={10} bottom={10} zIndex={300} backgroundColor={T.card} borderRadius={22} borderWidth={1.5} borderColor={T.line} justifyContent="center">
                      <TouchableOpacity onPress={clearMapSearch} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ position: "absolute", top: 12, right: 12, zIndex: 2 }}>
                        <Bubble size={32} bg={T.soft}><X size={15} color={T.ink} weight="bold" /></Bubble>
                      </TouchableOpacity>
                      {/* Scrolls if the map is short, so the buttons are never cut off */}
                      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }} showsVerticalScrollIndicator>
                        <CoverageCard place={selectedSearchItem.displayTitle} compact={COMPACT_RESULT_CARD} />
                      </ScrollView>
                    </YStack>
                  )}

                  {searchCardVisible && selectedAreaData && selectedSearchItem && !selectedSearchItem.outOfCoverage && (() => {
                    const c = statusColor(selectedAreaData);
                    const big = selectedAreaData.isChecking ? "…" : selectedAreaData.isOnline ? "ON" : "OFF";
                    return (
                      <YStack position="absolute" top={10} left={10} right={10} bottom={10} zIndex={300} backgroundColor={T.card} borderRadius={22} borderWidth={1.5} borderColor={c} overflow="hidden">
                        {/* Pin as home · close */}
                        <XStack position="absolute" top={12} right={12} zIndex={2} alignItems="center" gap={8}>
                          {searchIsHome ? (
                            <XStack height={32} paddingHorizontal={12} borderRadius={16} backgroundColor={T.accentSoft} alignItems="center" gap={5}>
                              <House size={13} color={T.accentText} weight="fill" />
                              <TText fontFamily={F.b} fontSize={12} color={T.accentText}>Your home</TText>
                            </XStack>
                          ) : (
                            <TouchableOpacity onPress={pinSearchAsHome} disabled={isSavingLoc} activeOpacity={0.85}>
                              <XStack height={32} paddingHorizontal={12} borderRadius={16} alignItems="center" gap={5}>
                                <GradientFill radius={16} />
                                {isSavingLoc ? <ActivityIndicator size="small" color="#FFF" /> : <PushPin size={13} color="#FFF" weight="fill" />}
                                <TText fontFamily={F.b} fontSize={12} color="#FFF">Pin as home</TText>
                              </XStack>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity onPress={clearMapSearch} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                            <Bubble size={32} bg={T.soft}><X size={15} color={T.ink} weight="bold" /></Bubble>
                          </TouchableOpacity>
                        </XStack>
                        <YStack flex={1} justifyContent="center" paddingHorizontal={18} paddingVertical={14}>
                          <XStack alignItems="center" gap={12} marginTop={COMPACT_RESULT_CARD ? 28 : 18}>
                            <YStack width={COMPACT_RESULT_CARD ? 46 : 56} height={COMPACT_RESULT_CARD ? 46 : 56} borderRadius={28} backgroundColor={c} justifyContent="center" alignItems="center">
                              {selectedAreaData.isChecking ? <ActivityIndicator color="#FFF" /> : selectedAreaData.isOnline ? <Lightning size={24} color="#FFF" weight="fill" /> : <LightningSlash size={24} color="#FFF" weight="fill" />}
                            </YStack>
                            <YStack flex={1}>
                              <TText fontFamily={F.b} fontSize={16} color={T.ink} numberOfLines={1}>{selectedSearchItem.displayTitle}</TText>
                              <TText fontFamily={F.r} fontSize={12} color={T.sub} numberOfLines={1}>{selectedAreaData.name} area</TText>
                            </YStack>
                          </XStack>
                          <XStack alignItems="flex-end" justifyContent="space-between" marginTop={COMPACT_RESULT_CARD ? 8 : 14}>
                            <YStack flex={1}>
                              <TText fontFamily={F.b} fontSize={COMPACT_RESULT_CARD ? 30 : 38} color={c === T.accent ? T.ink : c} letterSpacing={-1}>{big}</TText>
                              <TText fontFamily={F.m} fontSize={12.5} color={c === T.accent ? T.accentText : c} numberOfLines={1}>{selectedAreaData.finalStatusText}</TText>
                            </YStack>
                            {typeof selectedAreaData.uptime === "number" && !COMPACT_RESULT_CARD && (
                              <YStack alignItems="flex-end">
                                <TText fontFamily={F.r} fontSize={12} color={T.sub}>Uptime</TText>
                                <TText fontFamily={F.b} fontSize={18} color={T.ink}>{Math.round(selectedAreaData.uptime)}%</TText>
                              </YStack>
                            )}
                          </XStack>
                          <XStack marginTop={COMPACT_RESULT_CARD ? 10 : 16} gap={10}>
                            <YStack flex={1}><PillButton label="New search" variant="soft" height={44} onPress={clearMapSearch} /></YStack>
                            <YStack flex={1}>
                              <PillButton label="Analytics" height={44} onPress={() => openZone(selectedAreaData.id)} />
                            </YStack>
                          </XStack>
                        </YStack>
                      </YStack>
                    );
                  })()}
                </YStack>

                {/* Results drop down over the map, right under the search bar */}
                {showSearchDropdown && (
                  <YStack position="absolute" top={54} left={0} right={0} zIndex={500} backgroundColor={T.card} borderRadius={22} maxHeight={300} overflow="hidden" borderWidth={1} borderColor={T.line} {...T.shadow}>
                    <ScrollBox scrollIndicatorInsets={{ top: 14, bottom: 14 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                      {mapSearchQuery.length === 0 && recentMapSearch ? (
                        <YStack paddingHorizontal={14}>
                          <TText paddingTop={12} paddingBottom={4} fontSize={12} fontFamily={F.m} color={T.sub}>Recent search</TText>
                          <XStack paddingVertical={10} alignItems="center" gap={12}>
                            <TouchableOpacity style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }} onPress={() => handleSelectSearchResult(recentMapSearch)}>
                              <Bubble size={36} bg={T.soft}><Clock size={17} color={T.ink} weight="bold" /></Bubble>
                              <YStack flex={1}>
                                <TText fontFamily={F.m} fontSize={14} color={T.ink} numberOfLines={1}>{recentMapSearch.displayTitle}</TText>
                                <TText fontFamily={F.r} fontSize={11.5} color={T.sub} numberOfLines={1}>{recentMapSearch.finalStatusText || "View on map"}</TText>
                              </YStack>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => { setRecentMapSearch(null); AsyncStorage.removeItem("strompulse_recent_map_search"); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                              <Trash size={18} color={T.sub} weight="bold" />
                            </TouchableOpacity>
                          </XStack>
                        </YStack>
                      ) : isSearchingApi && combinedSearchResults.length === 0 ? (
                        <YStack padding={22} alignItems="center">
                          <ActivityIndicator size="small" color={T.accent} />
                          <TText fontFamily={F.r} fontSize={12.5} color={T.sub} marginTop={10}>Searching {selectedCity}…</TText>
                        </YStack>
                      ) : combinedSearchResults.length === 0 ? (
                        mapSearchQuery.trim().length < 3 ? (
                          <TText padding={22} fontFamily={F.r} fontSize={12.5} color={T.sub} textAlign="center">Type at least 3 letters</TText>
                        ) : (
                          <CoverageCard place={mapSearchQuery.trim()} compact />
                        )
                      ) : (
                        combinedSearchResults.map((item, idx) => (
                          <TouchableOpacity key={`${item.id}-${idx}`} onPress={() => handleSelectSearchResult(item)}>
                            <XStack paddingVertical={11} paddingHorizontal={14} alignItems="center" gap={12} borderTopWidth={idx ? 1 : 0} borderTopColor={T.line}>
                              <Bubble size={36} bg={T.accentSoft}>
                                {item.isGooglePlace || item.isStreet ? <MapPin size={17} color={T.accentText} weight="fill" /> : <SquaresFour size={17} color={T.accentText} weight="fill" />}
                              </Bubble>
                              <YStack flex={1}>
                                <TText fontFamily={F.m} fontSize={14} color={T.ink} numberOfLines={1}>{item.displayTitle}</TText>
                                <TText fontFamily={F.r} fontSize={11.5} color={T.sub} numberOfLines={1}>{item.finalStatusText || "View on map"}</TText>
                              </YStack>
                              <CaretRight size={15} color={T.sub} weight="bold" />
                            </XStack>
                          </TouchableOpacity>
                        ))
                      )}
                    </ScrollBox>
                  </YStack>
                )}
              </YStack>

              {/* Request a personal device */}
              {!isMapSearchFocused && (
                <TouchableOpacity activeOpacity={0.88} onPress={askForDevice} style={{ marginTop: 14 }} accessibilityRole="button" accessibilityLabel="Request a personal device">
                  <XStack backgroundColor={T.card} borderRadius={24} borderWidth={1.5} borderColor={T.line} padding={12} alignItems="center" gap={14} {...T.shadow}>
                    <YStack width={54} height={72} borderRadius={14} backgroundColor="#FFFFFF" overflow="hidden" alignItems="center" justifyContent="center">
                      <Image source={require("../../assets/images/stromdevice.jpg")} style={{ width: 54, height: 72 }} resizeMode="contain" />
                    </YStack>
                    <YStack flex={1}>
                      <TText fontFamily={F.b} fontSize={16.5} color={T.ink} letterSpacing={-0.3}>Request a personal device</TText>
                      <TText marginTop={2} fontFamily={F.r} fontSize={12.5} color={T.sub} lineHeight={17}>Get one for your own home or shop</TText>
                    </YStack>
                    <YStack width={42} height={42} borderRadius={21} justifyContent="center" alignItems="center">
                      <GradientFill radius={21} />
                      <ArrowRight size={19} color="#FFFFFF" weight="bold" />
                    </YStack>
                  </XStack>
                </TouchableOpacity>
              )}
            </ScrollView>
          )}

          {activeTab === "areas" && (
            <YStack flex={1}>
              <TText marginTop={14} marginBottom={10} fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>{`Communities in ${selectedCity}`}</TText>
              <XStack backgroundColor={T.card} borderRadius={22} paddingHorizontal={16} height={46} alignItems="center" {...T.shadow}>
                <MagnifyingGlass size={18} color={T.sub} weight="bold" />
                <TextInput placeholder="Search estates, campuses, hostels" placeholderTextColor={T.sub} style={{ flex: 1, marginLeft: 10, color: T.ink, fontFamily: F.r, fontSize: 14.5, paddingVertical: 0 }} value={areaSearchQuery} onChangeText={setAreaSearchQuery} />
                {areaSearchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setAreaSearchQuery("")} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <Bubble size={24} bg={T.soft}><X size={12} color={T.ink} weight="bold" /></Bubble>
                  </TouchableOpacity>
                )}
              </XStack>

              {/* Sub-tabs */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 12 }} contentContainerStyle={{ gap: 8 }}>
                {COMMUNITY_FILTERS.map((f) => {
                  const on = communityFilter === f.key;
                  const Icon = f.icon;
                  return (
                    <TouchableOpacity key={f.key} onPress={() => setCommunityFilter(f.key)} activeOpacity={0.85}>
                      <XStack height={40} paddingHorizontal={15} borderRadius={20} alignItems="center" gap={6} backgroundColor={on ? undefined : T.card} borderWidth={on ? 0 : 1} borderColor={T.line} overflow="hidden">
                        {on && <GradientFill radius={20} />}
                        <Icon size={16} color={on ? "#FFF" : T.ink} weight={on ? "fill" : "regular"} />
                        <TText fontFamily={on ? F.b : F.m} fontSize={13.5} color={on ? "#FFF" : T.ink}>{f.label}</TText>
                      </XStack>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Only the list scrolls, inside its own box that never goes past the screen */}
              <YStack flex={1} marginTop={12}>
                <YStack flexShrink={1} backgroundColor={T.card} borderRadius={24} overflow="hidden" {...T.shadow}>
                  {communityList.length === 0 ? (
                    <TText paddingVertical={22} paddingHorizontal={16} fontFamily={F.r} fontSize={13.5} color={T.sub} textAlign="center">
                      {communityFilter === "all" ? `No communities found in ${selectedCity}.` : `No ${COMMUNITY_FILTERS.find((f) => f.key === communityFilter)?.label.toLowerCase()} covered in ${selectedCity} yet.`}
                    </TText>
                  ) : (
                    <ScrollBox style={{ flexGrow: 0 }} scrollIndicatorInsets={{ top: 14, bottom: 14 }} showsVerticalScrollIndicator persistentScrollbar nestedScrollEnabled keyboardShouldPersistTaps="handled"
                      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}>
                      {communityList.map((item, idx) => {
                        const color = statusColor(item);
                        const big = item.isChecking ? "…" : item.outOfCoverage ? "N/A" : item.isOnline ? "ON" : "OFF";
                        const pillBg = item.isChecking ? `${T.warn}22` : item.outOfCoverage ? T.soft : item.isOnline ? T.accentSoft : `${T.danger}1F`;
                        return (
                          <TouchableOpacity key={item.id} activeOpacity={0.85} onPress={() => openZone(item.id)}>
                            <XStack paddingHorizontal={14} paddingVertical={12} alignItems="center" gap={12} borderTopWidth={idx ? 1 : 0} borderTopColor={T.line}>
                              <Bubble size={42} bg={item.outOfCoverage ? T.soft : pillBg}>
                                {item.isChecking ? <ActivityIndicator size="small" color={T.warn} /> : item.outOfCoverage ? <Question size={19} color={T.sub} weight="bold" /> : item.isOnline ? <Lightning size={20} color={T.accentText} weight="fill" /> : <LightningSlash size={20} color={T.danger} weight="fill" />}
                              </Bubble>
                              <YStack flex={1}>
                                <TText fontFamily={F.b} fontSize={15} color={T.ink} numberOfLines={1}>{item.name}</TText>
                                <TText fontFamily={F.r} fontSize={12} color={T.sub} numberOfLines={1}>{item.roads?.[0] || item.finalStatusText}</TText>
                              </YStack>
                              <YStack paddingHorizontal={10} height={26} borderRadius={13} backgroundColor={pillBg} justifyContent="center">
                                <TText fontFamily={F.b} fontSize={12.5} color={color === T.accent ? T.accentText : color}>{big}</TText>
                              </YStack>
                              <CaretRight size={15} color={T.sub} weight="bold" />
                            </XStack>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollBox>
                  )}
                </YStack>
              </YStack>
            </YStack>
          )}
        </YStack>
      </TabSafeArea>

      <ActionSheet config={deviceSheet} onClose={() => setDeviceSheet(null)} />

      {/* ---------- FULL-SCREEN MAP (double-tap the map) ---------- */}
      <Modal visible={isFullMapVisible} animationType="fade" statusBarTranslucent onRequestClose={() => setIsFullMapVisible(false)}>
        <View style={{ flex: 1, backgroundColor: T.page }}>
          <CustomMapView
            showCoverage
            region={mapRegion}
            minZoomLevel={10}
            // Drag only — no zooming in (same as the small map)
            zoomEnabled={false}
            scrollEnabled
            mapBoundaries={CITY_DATA[selectedCity]}
            markers={mapMarkers}
            onMarkerPress={(id: string) => { setIsFullMapVisible(false); openZone(id); }}
            showLocateButton
            locateBottom={Platform.OS === "ios" ? 48 : 28}
            legendTop={Platform.OS === "ios" ? 60 : 42}
          />
          <XStack position="absolute" top={Platform.OS === "ios" ? 58 : 40} right={16} alignItems="center" gap={8}>
            <XStack height={36} paddingHorizontal={14} borderRadius={18} backgroundColor={isDarkMode ? "rgba(18,26,22,0.92)" : "#FFFFFF"} alignItems="center" gap={6} {...T.shadow}>
              <MapPin size={14} color={T.accentText} weight="fill" />
              <TText fontFamily={F.b} fontSize={13} color={T.ink}>{selectedCity} · live power</TText>
            </XStack>
            <TouchableOpacity onPress={() => setIsFullMapVisible(false)} activeOpacity={0.85}>
              <Bubble size={40} bg={isDarkMode ? "rgba(18,26,22,0.92)" : "#FFFFFF"}><X size={18} color={T.ink} weight="bold" /></Bubble>
            </TouchableOpacity>
          </XStack>
        </View>
      </Modal>

      {/* ---------- HOME SHEET ---------- */}
      <Modal visible={isLocModalVisible} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setIsLocModalVisible(false)}>
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <TouchableOpacity style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" }} activeOpacity={1} onPress={() => setIsLocModalVisible(false)} />
          <KeyboardAvoidingView behavior="padding" style={{ height: Math.round(height * 0.88), flexShrink: 0, backgroundColor: T.page, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: "hidden" }}>
            <YStack paddingHorizontal={20} paddingTop={10}>
              <YStack width={44} height={5} borderRadius={3} backgroundColor={T.line} alignSelf="center" marginBottom={14} />
              <XStack alignItems="center" justifyContent="space-between" marginBottom={14}>
                <YStack flex={1} paddingRight={10}>
                  <TText fontFamily={F.b} fontSize={26} color={T.ink} letterSpacing={-0.6}>Your home</TText>
                  {!!defaultLocation && <TText fontFamily={F.r} fontSize={12.5} color={T.sub} numberOfLines={1}>{defaultLocation.name}{defaultLocStatus && defaultLocation.isCustom ? ` · via ${defaultLocStatus.name}` : ""}</TText>}
                </YStack>
                <TouchableOpacity onPress={() => setIsLocModalVisible(false)}>
                  <Bubble size={40} bg={T.card}><X size={17} color={T.ink} weight="bold" /></Bubble>
                </TouchableOpacity>
              </XStack>
              <Segmented
                value={homeModalTab}
                onChange={(k) => setHomeModalTab(k)}
                options={[
                  { key: "analytics", label: "Analytics", disabled: !defaultLocation, icon: (on) => <ChartBar size={15} color={on ? "#FFF" : T.sub} weight={on ? "fill" : "bold"} /> },
                  { key: "address", label: "Change address", icon: (on) => <MapPin size={15} color={on ? "#FFF" : T.sub} weight={on ? "fill" : "bold"} /> },
                ]}
              />
            </YStack>

            {homeModalTab === "analytics" && defaultLocation && defaultLocStatus ? (
              <ScrollView showsVerticalScrollIndicator contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                {/* Same as the area screen: status & vote, Today / This week / Streak, charts, prediction */}
                <ZoneAnalytics areaId={defaultLocStatus.id} areaName={defaultLocStatus.name} showRegister={false} />
              </ScrollView>
            ) : (
              <YStack flex={1}>
                <YStack paddingHorizontal={18} paddingTop={14}>
                  <XStack backgroundColor={T.card} borderRadius={22} paddingHorizontal={16} height={52} alignItems="center" borderWidth={1.5} borderColor={T.accent} {...T.shadow}>
                    <MagnifyingGlass size={18} color={T.accentText} weight="bold" />
                    <TextInput style={{ flex: 1, marginLeft: 10, color: T.ink, fontFamily: F.r, fontSize: 15, paddingVertical: 0 }} placeholder={`Search any street or road in ${selectedCity}`} placeholderTextColor={T.sub} value={locSearchQuery} onChangeText={(t) => { setLocSearchQuery(t); setSelectedLocResult(null); }} />
                    {isLocSearching && <ActivityIndicator size="small" color={T.accent} />}
                    {locSearchQuery.length > 0 && !isLocSearching && (
                      <TouchableOpacity onPress={() => { setLocSearchQuery(""); setSelectedLocResult(null); }}>
                        <Bubble size={26} bg={T.soft}><X size={13} color={T.ink} weight="bold" /></Bubble>
                      </TouchableOpacity>
                    )}
                  </XStack>
                </YStack>

                <ScrollBox style={{ flex: 1 }} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 20 }}>
                  {locSearchQuery.trim().length > 2 && !isLocSearching && locSearchResults.length === 0 && (
                    <TText marginTop={16} fontFamily={F.r} fontSize={13} color={T.sub} textAlign="center">No street or road in {selectedCity} matches “{locSearchQuery.trim()}”.</TText>
                  )}
                  {locSearchResults.length > 0 && (
                    <YStack>
                      <Title size={17} top={18}>{`Streets & addresses in ${selectedCity}`}</Title>
                      <YStack backgroundColor={T.card} borderRadius={24} paddingHorizontal={14} {...T.shadow}>
                        {locSearchResults.map((item, idx) => {
                          const sel = selectedLocResult?.id === item.id;
                          return (
                            <TouchableOpacity key={item.id} onPress={() => setSelectedLocResult(item)}>
                              <XStack paddingVertical={14} alignItems="center" gap={12} borderTopWidth={idx ? 1 : 0} borderTopColor={T.line}>
                                <Radio on={sel} />
                                <YStack flex={1}>
                                  <TText fontFamily={sel ? F.b : F.m} fontSize={14} color={T.ink} numberOfLines={1}>{item.title}</TText>
                                  {!!item.subtitle && <TText fontFamily={F.r} fontSize={11.5} color={T.sub} numberOfLines={1}>{item.subtitle}</TText>}
                                </YStack>
                              </XStack>
                            </TouchableOpacity>
                          );
                        })}
                      </YStack>
                    </YStack>
                  )}

                  <Title size={17} top={18}>Strompulse coverage areas</Title>
                  <YStack backgroundColor={T.card} borderRadius={24} paddingHorizontal={14} {...T.shadow}>
                    {(() => {
                      const list = cityGridItems.filter((i) => i.name.toLowerCase().includes(locSearchQuery.toLowerCase()));
                      if (list.length === 0) return <TText paddingVertical={16} fontFamily={F.r} fontSize={13} color={T.sub}>No coverage areas match.</TText>;
                      return list.map((item, idx) => {
                        const sel = selectedLocResult?.id === item.id;
                        return (
                          <TouchableOpacity key={item.id} onPress={() => setSelectedLocResult({ id: item.id, name: item.name, lat: item.lat, lng: item.lng, isCustom: false })}>
                            <XStack paddingVertical={14} alignItems="center" gap={12} borderTopWidth={idx ? 1 : 0} borderTopColor={T.line}>
                              <Radio on={sel} />
                              <TText flex={1} fontFamily={sel ? F.b : F.m} fontSize={14} color={T.ink}>{item.name}</TText>
                              <YStack width={9} height={9} borderRadius={5} backgroundColor={statusColor(item)} />
                            </XStack>
                          </TouchableOpacity>
                        );
                      });
                    })()}
                  </YStack>
                </ScrollBox>

                {/* Pinned button */}
                <YStack paddingHorizontal={18} paddingTop={10} paddingBottom={Platform.OS === "ios" ? 34 : 18} backgroundColor={T.page}>
                  {selectedLocResult && (
                    <XStack alignItems="center" gap={6} marginBottom={8} paddingHorizontal={4}>
                      <CheckCircle size={15} color={T.accentText} weight="fill" />
                      <TText flex={1} fontFamily={F.r} fontSize={12.5} color={T.sub} numberOfLines={1}>{selectedLocResult.name || selectedLocResult.title}</TText>
                    </XStack>
                  )}
                  <PillButton
                    label={selectedLocResult ? (defaultLocation ? "Confirm new address" : "Save home address") : "Choose an address"}
                    onPress={saveDefaultLocation}
                    disabled={!selectedLocResult}
                    loading={isSavingLoc}
                  />
                </YStack>
              </YStack>
            )}
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {isSidebarOpen && (
        <FreshSidebar anim={sidebarAnim} onClose={() => toggleSidebar(false)} navigation={navigation} fullName={fullName} avatar={displayAvatar} onLogout={handleLogoutPress} />
      )}
    </YStack>
  );
};

export default ElectricityScreen;
