import "react-native-get-random-values";
import { v4 as uuidv4 } from "uuid";
import React, { useState, useEffect, useRef } from "react";
import {
  Platform, StatusBar, RefreshControl, View, Animated, Keyboard,
  TextInput, ActivityIndicator, Image, SafeAreaView, Dimensions,
  Modal, TouchableOpacity, ScrollView, Alert, Switch
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import Svg, { Rect, Text as SvgText, Line } from "react-native-svg";
import { useTheme } from "../theme/ThemeContext";
import { F, useFreshFonts, useFresh, FreshTokens } from "../theme/fresh";
import { FreshHeader, Title, SeeAll, GlowCard, PillButton, Segmented, Pill, Radio, StatRow, Bubble, FreshSidebar } from "../components/fresh";
import {
  MapPin, CaretDown, CaretUp, CaretRight, House, SquaresFour, ChartBar, Lightning, LightningSlash, MagnifyingGlass, X, Clock, Trash,
  NotePencil, Plus, TrendUp, Question, CheckCircle, ArrowRight,
} from "phosphor-react-native";
import { useAllGridDevices, parseStromTimestamp } from "../hooks/useDeviceData";
import { DEVICE_LOCATIONS, CITIES } from "../constants/gridLocations";
import CustomMapView from "../components/CustomMapView";
import AuthService from "../services/authService";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { notifyNotificationsChanged } from "../utils/notificationCenter";
import { syncHomePowerSubscription } from "../utils/homePower";

const { height, width } = Dimensions.get("window");
// Map height chosen so the whole Home tab (city, tabs, home address, map, hardware card) fits on one screen
const HOME_MAP_HEIGHT = Math.max(240, Math.min(460, height - 590)); // room for the bigger home card
// On short screens the search-result card covers the whole map and uses a tighter layout
const COMPACT_RESULT_CARD = HOME_MAP_HEIGHT < 380;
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

// ---------------- chart ----------------
type ChartBar = { label: string; subLabel?: string; value: number | null; isFuture?: boolean };

const UptimeBarChart = ({ bars, yTitle, xTitle, isDarkMode, textColor, variant = "actual", minSlotWidth = 0, showValues = false, gridColor: gridColorProp, predictedColor = "#3B82F6" }: {
  bars: ChartBar[]; yTitle: string; xTitle?: string; isDarkMode: boolean; textColor: string; variant?: "actual" | "predicted"; minSlotWidth?: number; showValues?: boolean; gridColor?: string; predictedColor?: string;
}) => {
  const baseWidth = width - 88;
  const startX = 44;
  const chartWidth = Math.max(baseWidth, minSlotWidth * bars.length + startX + 8);
  const endX = chartWidth - 8;
  const slot = (endX - startX) / bars.length;
  const barW = Math.max(6, Math.min(24, slot * 0.55));
  const rotateLabels = bars.length > 12;
  const top = showValues ? 22 : 12;
  const plotH = 140;
  const axisY = top + plotH;
  const labelArea = rotateLabels ? 34 : bars.some((b) => b.subLabel) ? 30 : 18;
  const chartHeight = axisY + labelArea + (xTitle ? 18 : 4);
  const gridColor = gridColorProp || (isDarkMode ? "#252C28" : "#E2E8F0");

  const svg = (
    <Svg width={chartWidth} height={chartHeight}>
      <SvgText x={12} y={top + plotH / 2} fill={textColor} fontSize={10} fontFamily={F.m} textAnchor="middle" transform={`rotate(-90, 12, ${top + plotH / 2})`}>{yTitle}</SvgText>
      {[100, 80, 60, 40, 20, 0].map((v) => {
        const y = top + plotH * (1 - v / 100);
        return (
          <React.Fragment key={`g${v}`}>
            <SvgText x={startX - 6} y={y + 3} fill={textColor} fontSize={9} fontFamily={F.r} textAnchor="end">{v}</SvgText>
            <Line x1={startX} y1={y} x2={endX} y2={y} stroke={gridColor} strokeWidth={1} strokeDasharray={v === 0 ? undefined : "4,4"} />
          </React.Fragment>
        );
      })}
      {bars.map((b, i) => {
        const cx = startX + slot * i + slot / 2;
        const hasValue = !b.isFuture && b.value !== null && b.value !== undefined;
        const v = hasValue ? (b.value as number) : 0;
        const h = hasValue ? Math.max(4, (v / 100) * plotH) : 4;
        const y = axisY - h;
        let fill = variant === "predicted" ? predictedColor : v >= 70 ? "#00A878" : v >= 40 ? "#F59E0B" : "#EF4444";
        if (!hasValue) fill = gridColor;
        return (
          <React.Fragment key={`b${i}`}>
            <Rect x={cx - barW / 2} y={y} width={barW} height={h} rx={Math.min(barW / 2, 6)} fill={fill} opacity={variant === "predicted" && hasValue ? 0.85 : 1} />
            {showValues && hasValue && <SvgText x={cx} y={y - 5} fill={textColor} fontSize={9} fontFamily={F.m} textAnchor="middle">{`${v}%`}</SvgText>}
            {rotateLabels ? (
              <SvgText x={cx + 3} y={axisY + 6} fill={textColor} fontSize={8} fontFamily={F.r} textAnchor="end" transform={`rotate(-90, ${cx + 3}, ${axisY + 6})`}>{b.label}</SvgText>
            ) : (
              <>
                <SvgText x={cx} y={axisY + 13} fill={textColor} fontSize={10} fontFamily={F.m} textAnchor="middle">{b.label}</SvgText>
                {b.subLabel ? <SvgText x={cx} y={axisY + 25} fill={textColor} fontSize={8} fontFamily={F.r} textAnchor="middle">{b.subLabel}</SvgText> : null}
              </>
            )}
          </React.Fragment>
        );
      })}
      {xTitle ? <SvgText x={startX + (endX - startX) / 2} y={chartHeight - 4} fill={textColor} fontSize={10} fontFamily={F.m} textAnchor="middle">{xTitle}</SvgText> : null}
    </Svg>
  );

  if (chartWidth > baseWidth) {
    return (
      <YStack>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>{svg}</ScrollView>
        <XStack justifyContent="flex-end" alignItems="center" gap={4} marginTop={4}>
          <Feather name="chevrons-right" size={10} color={textColor} />
          <TText fontFamily={F.r} fontSize={10} color={textColor}>Scroll for more hours</TText>
        </XStack>
      </YStack>
    );
  }
  return svg;
};


const SyncNotice = ({ visible, T }: { visible: boolean; T: FreshTokens }) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(fadeAnim, { toValue: visible ? 1 : 0, duration: 250, useNativeDriver: true }).start(); }, [visible]);
  if (!visible) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", top: 120, alignSelf: "center", zIndex: 200, opacity: fadeAnim, backgroundColor: T.nav, paddingVertical: 11, paddingHorizontal: 18, borderRadius: 20, flexDirection: "row", alignItems: "center" }}>
      <ActivityIndicator size="small" color={T.accent} style={{ marginRight: 10 }} />
      <TText fontFamily={F.m} fontSize={12.5} color="#FFFFFF">Updating city grid…</TText>
    </Animated.View>
  );
};

type Range = "Today" | "This Week" | "This Month";

const ElectricityScreen = ({ navigation }: any) => {
  const { isDarkMode } = useTheme();
  const T = useFresh();
  const fontsReady = useFreshFonts();

  // Areas no longer have their own tab — search any street or area on the live grid map instead
  const [activeTab, setActiveTab] = useState<"map" | "stats">("map");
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
  const [homeChartTimeRange, setHomeChartTimeRange] = useState<Range>("Today");
  const [chartTimeRange, setChartTimeRange] = useState<Range>("Today");

  const [locSearchQuery, setLocSearchQuery] = useState("");
  const [locSearchResults, setLocSearchResults] = useState<any[]>([]);
  const [isLocSearching, setIsLocSearching] = useState(false);
  const [selectedLocResult, setSelectedLocResult] = useState<any>(null);
  const [isSavingLoc, setIsSavingLoc] = useState(false);

  const [apiSearchResults, setApiSearchResults] = useState<any[]>([]);
  const [isSearchingApi, setIsSearchingApi] = useState(false);
  const [sessionToken, setSessionToken] = useState(uuidv4());

  const [showSyncNotice, setShowSyncNotice] = useState(true);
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

  useEffect(() => { const t = setTimeout(() => setShowSyncNotice(false), 4000); return () => clearTimeout(t); }, []);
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
    defaultLocStatus = defaultLocation.isCustom ? getNearestNode(defaultLocation.lat, defaultLocation.lng, gridItems) : gridItems.find((g) => g.id === defaultLocation.id);
  }
  const homeDevice = defaultLocStatus?.fullDeviceData || null;

  // ---------- analytics data ----------
  const getCityPct = (sMs: number, eMs: number, nowMs: number) => {
    let total = 0, counted = 0;
    cityGridItems.forEach((item) => {
      if (item.fullDeviceData) {
        const pct = calculateIntervalUptime(item.fullDeviceData, sMs, eMs, nowMs);
        if (pct !== null) { total += pct; counted++; }
      }
    });
    return counted > 0 ? Math.round(total / counted) : null;
  };

  const pctFor = (source: "city" | "home", s: number, e: number, nowMs: number) =>
    source === "home" ? (homeDevice ? calculateIntervalUptime(homeDevice, s, e, nowMs) : null) : getCityPct(s, e, nowMs);

  const buildRangeBars = (range: Range, source: "city" | "home"): ChartBar[] => {
    const now = new Date(currentTime);
    const nowMs = now.getTime();
    if (range === "Today") {
      const sod = startOfDay(now);
      return Array.from({ length: 24 }, (_, h) => {
        const s = new Date(sod.getFullYear(), sod.getMonth(), sod.getDate(), h).getTime();
        const isFuture = s >= nowMs;
        return { label: formatHourLabel(h), value: isFuture ? null : pctFor(source, s, s + 3600000, nowMs), isFuture };
      });
    }
    if (range === "This Week") {
      const sow = startOfIsoWeek(now);
      return DAY_NAMES.map((name, i) => {
        const d = new Date(sow.getFullYear(), sow.getMonth(), sow.getDate() + i);
        const s = d.getTime();
        const e = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
        const isFuture = s >= nowMs;
        return { label: name, subLabel: `${d.getDate()} ${MONTHS[d.getMonth()]}`, value: isFuture ? null : pctFor(source, s, e, nowMs), isFuture };
      });
    }
    const y = now.getFullYear(), m = now.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    const ranges: [number, number][] = [];
    for (let st = 1; st <= lastDay; st += 7) ranges.push([st, Math.min(st + 6, lastDay)]);
    return ranges.map(([a, b], i) => {
      const s = new Date(y, m, a).getTime();
      const e = new Date(y, m, b + 1).getTime();
      const isFuture = s > nowMs;
      return { label: `Wk ${i + 1}`, subLabel: a === b ? `${a} ${MONTHS[m]}` : `${a}–${b} ${MONTHS[m]}`, value: isFuture ? null : pctFor(source, s, e, nowMs), isFuture };
    });
  };

  // Prediction = average uptime for the same weekday over the previous 4 weeks
  const buildPrediction = (source: "city" | "home") => {
    const now = new Date(currentTime);
    const nowMs = now.getTime();
    const thisMon = startOfIsoWeek(now);
    const nextMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() + 7);
    const bars: ChartBar[] = DAY_NAMES.map((name, i) => {
      const target = new Date(nextMon.getFullYear(), nextMon.getMonth(), nextMon.getDate() + i);
      const samples: number[] = [];
      for (let w = 1; w <= 4; w++) {
        const d = new Date(target.getFullYear(), target.getMonth(), target.getDate() - 7 * w);
        const s = d.getTime();
        if (s >= nowMs) continue;
        const e = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
        const v = pctFor(source, s, e, nowMs);
        if (v !== null && v !== undefined) samples.push(v);
      }
      return { label: name, subLabel: `${target.getDate()} ${MONTHS[target.getMonth()]}`, value: samples.length ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : null };
    });
    return { bars, ...getIsoWeek(nextMon) };
  };

  const xTitleFor = (r: Range) => (r === "Today" ? "Hour of day" : r === "This Week" ? "Day of week" : "Week of month");

  const pctColor = (v: number | null) => (v === null ? T.sub : v >= 70 ? T.accentText : v >= 40 ? T.warn : T.danger);
  const avgOf = (bars: ChartBar[]) => {
    const w = bars.filter((b) => !b.isFuture && b.value !== null && b.value !== undefined);
    return w.length ? Math.round(w.reduce((a, b) => a + (b.value as number), 0) / w.length) : null;
  };

  // Today / This week / This month
  const renderRangeSelector = (value: Range, onChange: (r: Range) => void) => (
    <XStack gap={8}>
      {(["Today", "This Week", "This Month"] as Range[]).map((r) => (
        <Pill key={r} label={r === "Today" ? "Today" : r === "This Week" ? "This week" : "This month"} active={value === r} onPress={() => onChange(r)} />
      ))}
    </XStack>
  );

  // Average · best · worst — big numbers like "Protein / Carbs / Fat"
  const renderRangeSummary = (bars: ChartBar[], range: Range) => {
    const withData = bars.filter((b) => !b.isFuture && b.value !== null && b.value !== undefined);
    const avg = avgOf(bars);
    const best = withData.length ? withData.reduce((a, b) => ((b.value as number) > (a.value as number) ? b : a)) : null;
    const worst = withData.length ? withData.reduce((a, b) => ((b.value as number) < (a.value as number) ? b : a)) : null;
    const word = range === "Today" ? "hour" : range === "This Week" ? "day" : "week";
    return (
      <YStack marginTop={16} paddingTop={14} borderTopWidth={1} borderTopColor={T.line}>
        <StatRow items={[
          { label: "Average", value: avg !== null ? `${avg}%` : "—", color: pctColor(avg) },
          { label: `Best ${word}`, value: best ? `${best.label} · ${best.value}%` : "—" },
          { label: `Worst ${word}`, value: worst ? `${worst.label} · ${worst.value}%` : "—" },
        ]} />
      </YStack>
    );
  };

  const renderAnalyticsCard = (title: string, subtitle: string, range: Range, setRange: (r: Range) => void, source: "city" | "home") => {
    const bars = buildRangeBars(range, source);
    const avg = avgOf(bars);
    return (
      <GlowCard style={{ marginBottom: 14 }}>
        <XStack alignItems="flex-start" justifyContent="space-between" marginBottom={14}>
          <YStack flex={1} paddingRight={10}>
            <TText fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>{title}</TText>
            <TText fontFamily={F.r} fontSize={12.5} color={T.sub} marginTop={2}>{subtitle}</TText>
          </YStack>
          <YStack alignItems="flex-end">
            <TText fontFamily={F.b} fontSize={26} color={T.ink} letterSpacing={-0.8}>{avg !== null ? `${avg}%` : "—"}</TText>
            <TText fontFamily={F.m} fontSize={11.5} color={pctColor(avg)}>uptime</TText>
          </YStack>
        </XStack>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>{renderRangeSelector(range, setRange)}</ScrollView>
        <UptimeBarChart bars={bars} yTitle="Uptime (%)" xTitle={xTitleFor(range)} isDarkMode={isDarkMode} textColor={T.sub} gridColor={T.line} predictedColor={T.accent} minSlotWidth={range === "Today" ? 20 : 0} />
        <XStack gap={14} marginTop={10} flexWrap="wrap">
          {[{ c: T.accent, l: "70%+" }, { c: T.warn, l: "40–69%" }, { c: T.danger, l: "<40%" }, { c: T.line, l: "No data" }].map((x) => (
            <XStack key={x.l} alignItems="center" gap={6}>
              <YStack width={8} height={8} borderRadius={4} backgroundColor={x.c} />
              <TText fontFamily={F.r} fontSize={11} color={T.sub}>{x.l}</TText>
            </XStack>
          ))}
        </XStack>
        {source === "home" && renderRangeSummary(bars, range)}
      </GlowCard>
    );
  };

  const renderPredictionCard = (source: "city" | "home") => {
    const { bars, week, year } = buildPrediction(source);
    const hasAny = bars.some((b) => b.value !== null);
    return (
      <GlowCard style={{ marginBottom: 14 }}>
        <XStack alignItems="center" gap={12} marginBottom={14}>
          <Bubble size={42} bg={T.accentSoft}><TrendUp size={20} color={T.accentText} weight="bold" /></Bubble>
          <YStack flex={1}>
            <TText fontFamily={F.b} fontSize={17} color={T.ink} letterSpacing={-0.3}>Next week's forecast</TText>
            <TText fontFamily={F.r} fontSize={12.5} color={T.sub}>Week {week}, {year} · from the last 4 weeks</TText>
          </YStack>
        </XStack>
        {hasAny ? (
          <UptimeBarChart bars={bars} yTitle="Expected Uptime (%)" xTitle="Day" isDarkMode={isDarkMode} textColor={T.sub} gridColor={T.line} predictedColor={T.accent} variant="predicted" showValues />
        ) : (
          <TText fontFamily={F.r} fontSize={13} color={T.sub} textAlign="center" paddingVertical={24}>Not enough history yet to predict next week.</TText>
        )}
      </GlowCard>
    );
  };


  // ---------- home address ----------
  const saveDefaultLocation = async () => {
    if (!selectedLocResult) return;
    setIsSavingLoc(true);
    try {
      let toSave = { ...selectedLocResult, city: selectedCity };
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

  // Change Home Address search (Google, restricted to city)
  useEffect(() => {
    const t = setTimeout(async () => {
      const q = locSearchQuery.trim();
      if (q.length > 2) {
        setIsLocSearching(true);
        try {
          const results = await cityAutocomplete(q, selectedCity);
          setLocSearchResults(results.map((r: any) => ({ id: r.id, name: r.fullText, title: r.title, subtitle: r.subtitle, isGooglePlace: true, isCustom: true })));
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
          const results = await cityAutocomplete(q, selectedCity, sessionToken);
          setApiSearchResults(results.map((r: any) => ({ id: r.id, displayTitle: r.title, subtitle: r.subtitle, isGooglePlace: true, finalStatusText: r.subtitle || `Street in ${selectedCity}` })));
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
    if (lat && lng && !isInsideCity(lat, lng, selectedCity)) {
      Alert.alert("Outside coverage", `That address is outside ${selectedCity}. Please search within ${selectedCity}.`);
      return;
    }
    if (lat && lng && !areaId) {
      const nearest = getNearestNode(lat, lng, cityGridItems.length ? cityGridItems : gridItems);
      if (nearest) areaId = nearest.id;
    }
    setSelectedAreaId(areaId);
    const chosen = { ...item, lat, lng };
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

  const onRefresh = async () => { setRefreshing(true); setCurrentTime(Date.now()); setTimeout(() => setRefreshing(false), 1000); };

  if (!fontsReady || (devicesLoading && devices.length === 0)) {
    return (
      <YStack flex={1} backgroundColor={T.page} justifyContent="center" alignItems="center">
        <ActivityIndicator size="large" color={T.accent} />
      </YStack>
    );
  }

  const selectedAreaData = selectedAreaId ? gridItems.find((i) => i.id === selectedAreaId) : null;
  // While a search result is shown, the card covers the map and coverage/markers are hidden
  const searchCardVisible = !!selectedSearchItem && !!selectedAreaData;
  const showSearchDropdown = isMapSearchFocused && !selectedSearchItem && (mapSearchQuery.length > 0 || !!recentMapSearch);

  const statusColor = (item: any) => item?.isChecking ? T.warn : item?.outOfCoverage ? T.sub : item?.isPartial ? T.warn : item?.isOnline ? T.accent : T.danger;
  const homeColor = defaultLocStatus ? statusColor(defaultLocStatus) : T.accent;
  // Soft wash of the status colour for the home card background
  const homeTint = `${homeColor}${isDarkMode ? "26" : "1F"}`;

  // Home numbers (today / this week)
  const nowMs = currentTime;
  const homeToday = homeDevice ? pctFor("home", startOfDay(new Date(nowMs)).getTime(), nowMs + 1, nowMs) : null;
  const homeWeek = homeDevice ? pctFor("home", startOfIsoWeek(new Date(nowMs)).getTime(), nowMs + 1, nowMs) : null;

  const homeBig = !defaultLocStatus ? "—" : defaultLocStatus.isChecking ? "…" : defaultLocStatus.outOfCoverage ? "N/A" : defaultLocStatus.isOnline ? "ON" : "OFF";
  const homeLine = !defaultLocStatus ? "" : defaultLocStatus.isChecking ? "Checking power" : defaultLocStatus.isPartial ? "Partial power" : defaultLocStatus.isOnline ? "Power is available" : "Power outage";

  return (
    <YStack flex={1} backgroundColor={T.page}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <SyncNotice visible={showSyncNotice} T={T} />

      <SafeAreaView style={{ flex: 1 }}>
        <FreshHeader onMenu={() => toggleSidebar(true)} />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 130, paddingHorizontal: 18 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.accent} />}
        >
          {/* City — big pill */}
          <YStack zIndex={10000} marginTop={8}>
            <TouchableOpacity activeOpacity={0.85} onPress={() => setIsCityDropdownOpen(!isCityDropdownOpen)}>
              <XStack backgroundColor={T.card} borderRadius={26} paddingVertical={10} paddingLeft={10} paddingRight={16} alignItems="center" gap={12} {...T.shadow}>
                <Bubble size={44} bg={T.accentSoft}><MapPin size={21} color={T.accentText} weight="fill" /></Bubble>
                <YStack flex={1}>
                  <TText fontFamily={F.r} fontSize={11.5} color={T.sub}>Select your city</TText>
                  <TText fontFamily={F.b} fontSize={17} color={T.ink} letterSpacing={-0.2}>{selectedCity}</TText>
                </YStack>
                <Bubble size={34} bg={T.soft}>{isCityDropdownOpen ? <CaretUp size={15} color={T.ink} weight="bold" /> : <CaretDown size={15} color={T.ink} weight="bold" />}</Bubble>
              </XStack>
            </TouchableOpacity>
            {isCityDropdownOpen && (
              <YStack position="absolute" top={72} left={0} right={0} backgroundColor={T.card} borderRadius={24} paddingHorizontal={16} zIndex={10001} {...T.shadow} borderWidth={1} borderColor={T.line}>
                {CITIES.map((city: any, idx: number) => {
                  const on = selectedCity === city.name;
                  return (
                    <TouchableOpacity key={idx} disabled={!city.available} onPress={() => { setSelectedCity(city.name); setIsCityDropdownOpen(false); }}>
                      <XStack alignItems="center" gap={12} paddingVertical={15} borderTopWidth={idx ? 1 : 0} borderTopColor={T.line} opacity={city.available ? 1 : 0.5}>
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

          {/* Tabs */}
          <YStack marginTop={14}>
            <Segmented
              value={activeTab}
              onChange={(k) => setActiveTab(k)}
              options={[
                { key: "map", label: "Home", icon: (on) => <House size={16} color={on ? "#FFF" : T.sub} weight={on ? "fill" : "bold"} /> },
                { key: "stats", label: "Analytics", icon: (on) => <ChartBar size={16} color={on ? "#FFF" : T.sub} weight={on ? "fill" : "bold"} /> },
              ]}
            />
          </YStack>

          {activeTab === "map" && (
            <YStack zIndex={9000}>
              {/* Home — hero card like the reference's meal card */}
              <Title right={defaultLocation ? <SeeAll label="Analytics" onPress={() => { setHomeModalTab("analytics"); setIsLocModalVisible(true); }} /> : undefined}>Your home address</Title>
              {defaultLocation ? (
                // The whole home card takes the colour of the electricity status (green on, red off, amber checking/partial)
                <GlowCard
                  padding={16}
                  radius={28}
                  colors={[T.card, homeTint]}
                  style={{ borderWidth: 1.5, borderColor: homeColor }}
                >
                  <TouchableOpacity activeOpacity={0.9} onPress={() => { setHomeModalTab("analytics"); setIsLocModalVisible(true); }}>
                    <XStack alignItems="center" gap={12}>
                      <YStack width={56} height={56} borderRadius={28} backgroundColor={homeColor} justifyContent="center" alignItems="center">
                        {defaultLocStatus?.isChecking ? <ActivityIndicator color="#FFF" /> : defaultLocStatus?.isOnline ? <Lightning size={26} color="#FFF" weight="fill" /> : <LightningSlash size={26} color="#FFF" weight="fill" />}
                      </YStack>
                      <YStack flex={1}>
                        <TText fontFamily={F.b} fontSize={18} color={T.ink} letterSpacing={-0.3}>Home</TText>
                        <TText fontFamily={F.r} fontSize={13} color={T.sub} numberOfLines={1}>{defaultLocation.name}</TText>
                      </YStack>
                      <YStack alignItems="flex-end">
                        <TText fontFamily={F.b} fontSize={30} color={homeColor === T.accent ? T.ink : homeColor} letterSpacing={-1}>{homeBig}</TText>
                        <TText fontFamily={F.m} fontSize={12} color={homeColor === T.accent ? T.accentText : homeColor}>{homeLine}</TText>
                      </YStack>
                    </XStack>
                    <XStack alignItems="flex-end" justifyContent="space-between" marginTop={16}>
                      <StatRow items={[
                        { label: "Today", value: homeToday !== null ? `${homeToday}%` : "—" },
                        { label: "This week", value: homeWeek !== null ? `${homeWeek}%` : "—" },
                        { label: "Area", value: defaultLocStatus?.name ? String(defaultLocStatus.name).split(" ")[0] : "—" },
                      ]} />
                      <TouchableOpacity onPress={() => { setHomeModalTab("address"); setIsLocModalVisible(true); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <NotePencil size={24} color={T.ink} weight="fill" />
                      </TouchableOpacity>
                    </XStack>
                  </TouchableOpacity>
                </GlowCard>
              ) : (
                <TouchableOpacity activeOpacity={0.85} onPress={() => { setHomeModalTab("address"); setIsLocModalVisible(true); }}>
                  <XStack height={62} borderRadius={24} backgroundColor={T.soft} alignItems="center" justifyContent="center" gap={10}>
                    <Plus size={22} color={T.ink} weight="bold" />
                    <TText fontFamily={F.m} fontSize={14.5} color={T.ink}>Add your home address</TText>
                  </XStack>
                </TouchableOpacity>
              )}

              {/* Live map */}
              <Title
                right={
                  <XStack gap={10}>
                    {[{ c: T.accent, l: "On" }, { c: T.warn, l: "Checking" }, { c: T.danger, l: "Off" }].map((x) => (
                      <XStack key={x.l} alignItems="center" gap={4}>
                        <YStack width={8} height={8} borderRadius={4} backgroundColor={x.c} />
                        <TText fontFamily={F.r} fontSize={11.5} color={T.sub}>{x.l}</TText>
                      </XStack>
                    ))}
                  </XStack>
                }
              >
                Explore other areas
              </Title>
              <TText fontFamily={F.r} fontSize={12.5} color={T.sub} marginTop={-6} marginBottom={10}>
                Search any street or area in {selectedCity} to see if it has power right now.
              </TText>
              <YStack height={HOME_MAP_HEIGHT} borderRadius={28} overflow="hidden" backgroundColor={T.card} {...T.shadow}>
                <CustomMapView
                  showCoverage={!searchCardVisible}
                  region={mapRegion}
                  minZoomLevel={10}
                  zoomEnabled={false}
                  scrollEnabled={true}
                  mapBoundaries={CITY_DATA[selectedCity]}
                  markers={searchCardVisible ? [] : cityGridItems.map((item) => ({ id: item.id, title: item.name, connectionState: item.connectionState, latitude: item.lat, longitude: item.lng }))}
                  onMarkerPress={(id: string) => {
                    const tapped = gridItems.find((i) => i.id === id);
                    if (tapped) navigation.navigate("CommunityZonesScreen", { areaId: tapped.id, areaName: tapped.name, isOnline: tapped.isOnline, uptime: tapped.uptime });
                  }}
                />

                {/* Search pill (green border) */}
                <XStack position="absolute" top={12} left={12} right={12} zIndex={100} backgroundColor={T.card} borderRadius={22} paddingHorizontal={16} height={50} alignItems="center" borderWidth={1.5} borderColor={T.accent} {...T.shadow}>
                  <MagnifyingGlass size={19} color={T.accentText} weight="bold" />
                  <TextInput
                    placeholder={`Search streets & areas in ${selectedCity}`}
                    placeholderTextColor={T.sub}
                    style={{ flex: 1, marginLeft: 10, fontSize: 14.5, fontFamily: F.r, color: T.ink, paddingVertical: 0 }}
                    value={mapSearchQuery}
                    onFocus={() => setIsMapSearchFocused(true)}
                    onChangeText={(t) => { setMapSearchQuery(t); setSelectedSearchItem(null); setSelectedAreaId(null); setIsMapSearchFocused(true); }}
                    returnKeyType="search"
                  />
                  {isSearchingApi && <ActivityIndicator size="small" color={T.accent} style={{ marginRight: 8 }} />}
                  {mapSearchQuery.length > 0 && (
                    <TouchableOpacity onPress={clearMapSearch} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Bubble size={26} bg={T.soft}><X size={13} color={T.ink} weight="bold" /></Bubble>
                    </TouchableOpacity>
                  )}
                </XStack>

                {showSearchDropdown && (
                  <YStack position="absolute" top={70} left={12} right={12} zIndex={101} backgroundColor={T.card} borderRadius={22} maxHeight={Math.max(110, HOME_MAP_HEIGHT - 82)} overflow="hidden" {...T.shadow}>
                    <ScrollView keyboardShouldPersistTaps="handled">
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
                        <YStack padding={22} alignItems="center">
                          <TText fontFamily={F.r} fontSize={12.5} color={T.sub} textAlign="center">
                            {mapSearchQuery.trim().length < 3 ? "Type at least 3 letters" : `No matching address in ${selectedCity}.`}
                          </TText>
                        </YStack>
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
                    </ScrollView>
                  </YStack>
                )}

                {searchCardVisible && selectedAreaData && selectedSearchItem && (() => {
                  const c = statusColor(selectedAreaData);
                  const big = selectedAreaData.isChecking ? "…" : selectedAreaData.isOnline ? "ON" : "OFF";
                  return (
                    <YStack position="absolute" top={COMPACT_RESULT_CARD ? 10 : 74} left={10} right={10} bottom={10} zIndex={300} backgroundColor={T.card} borderRadius={24} borderWidth={1.5} borderColor={c} overflow="hidden">
                      <TouchableOpacity onPress={clearMapSearch} style={{ position: "absolute", top: 12, right: 12, zIndex: 2 }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Bubble size={32} bg={T.soft}><X size={15} color={T.ink} weight="bold" /></Bubble>
                      </TouchableOpacity>
                      <YStack flex={1} justifyContent="center" paddingHorizontal={18} paddingVertical={14}>
                        <XStack alignItems="center" gap={12} paddingRight={36}>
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
                          <YStack flex={1}><PillButton label="New search" variant="soft" height={46} onPress={clearMapSearch} /></YStack>
                          <YStack flex={1}>
                            <PillButton label="Analytics" height={46} onPress={() => navigation.navigate("CommunityZonesScreen", { areaId: selectedAreaData.id, areaName: selectedAreaData.name, isOnline: selectedAreaData.isOnline, uptime: selectedAreaData.uptime })} />
                          </YStack>
                        </XStack>
                      </YStack>
                    </YStack>
                  );
                })()}
              </YStack>

            </YStack>
          )}

          {activeTab === "stats" && (
            <YStack>
              <Title>{`${selectedCity} analytics`}</Title>
              {renderAnalyticsCard(`${selectedCity} uptime`, "Average electricity across the city", chartTimeRange, setChartTimeRange, "city")}
              {renderPredictionCard("city")}
            </YStack>
          )}
        </ScrollView>
      </SafeAreaView>

      {/* ---------- HOME SHEET ---------- */}
      <Modal visible={isLocModalVisible} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setIsLocModalVisible(false)}>
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <TouchableOpacity style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" }} activeOpacity={1} onPress={() => setIsLocModalVisible(false)} />
          <View style={{ height: Math.round(height * 0.82), flexShrink: 0, backgroundColor: T.page, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: "hidden" }}>
            <YStack paddingHorizontal={20} paddingTop={10}>
              <YStack width={44} height={5} borderRadius={3} backgroundColor={T.line} alignSelf="center" marginBottom={14} />
              <XStack alignItems="center" justifyContent="space-between" marginBottom={14}>
                <TText fontFamily={F.b} fontSize={26} color={T.ink} letterSpacing={-0.6}>Your home</TText>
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

            {homeModalTab === "analytics" && defaultLocation ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                <XStack backgroundColor={homeColor} borderRadius={24} padding={16} alignItems="center" gap={12} marginBottom={14}>
                  <Bubble size={46} bg="rgba(255,255,255,0.22)">
                    {defaultLocStatus?.isOnline ? <Lightning size={22} color="#FFF" weight="fill" /> : <LightningSlash size={22} color="#FFF" weight="fill" />}
                  </Bubble>
                  <YStack flex={1}>
                    <TText fontFamily={F.b} fontSize={16} color="#FFF" numberOfLines={1}>{defaultLocation.name}</TText>
                    <TText fontFamily={F.r} fontSize={12.5} color="rgba(255,255,255,0.85)" numberOfLines={1}>
                      {defaultLocStatus?.finalStatusText || "Checking status"}{defaultLocStatus && defaultLocation.isCustom ? ` · via ${defaultLocStatus.name}` : ""}
                    </TText>
                  </YStack>
                  <TText fontFamily={F.b} fontSize={24} color="#FFF">{homeBig}</TText>
                </XStack>
                {renderAnalyticsCard("Electricity analytics", "How much power your home area has had", homeChartTimeRange, setHomeChartTimeRange, "home")}
                {renderPredictionCard("home")}
              </ScrollView>
            ) : (
              <YStack flex={1}>
                <YStack paddingHorizontal={18} paddingTop={14}>
                  <XStack backgroundColor={T.card} borderRadius={22} paddingHorizontal={16} height={50} alignItems="center" {...T.shadow}>
                    <MagnifyingGlass size={18} color={T.sub} weight="bold" />
                    <TextInput style={{ flex: 1, marginLeft: 10, color: T.ink, fontFamily: F.r, fontSize: 14.5, paddingVertical: 0 }} placeholder={`Search your address in ${selectedCity}`} placeholderTextColor={T.sub} value={locSearchQuery} onChangeText={(t) => { setLocSearchQuery(t); setSelectedLocResult(null); }} />
                    {isLocSearching && <ActivityIndicator size="small" color={T.accent} />}
                    {locSearchQuery.length > 0 && !isLocSearching && (
                      <TouchableOpacity onPress={() => { setLocSearchQuery(""); setSelectedLocResult(null); }}>
                        <Bubble size={26} bg={T.soft}><X size={13} color={T.ink} weight="bold" /></Bubble>
                      </TouchableOpacity>
                    )}
                  </XStack>
                </YStack>

                <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 20 }}>
                  {locSearchResults.length > 0 && (
                    <YStack>
                      <Title size={17} top={18}>{`Addresses in ${selectedCity}`}</Title>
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

                  <Title size={17} top={18}>StromPulse coverage areas</Title>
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
                </ScrollView>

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
          </View>
        </View>
      </Modal>

      {isSidebarOpen && (
        <FreshSidebar anim={sidebarAnim} onClose={() => toggleSidebar(false)} navigation={navigation} fullName={fullName} avatar={displayAvatar} onLogout={handleLogoutPress} />
      )}
    </YStack>
  );
};

export default ElectricityScreen;
