import React, { useState, useCallback, useMemo, useEffect } from "react";
import { StatusBar, Platform, ScrollView, TouchableOpacity, Alert, RefreshControl } from "react-native";
import { ScrollBox } from "../components/ScrollList";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack, GradientFill } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import TabSafeArea from "../components/TabSafeArea";
import { useTheme } from "../theme/ThemeContext";
import { supabase } from "../config/supabase";
import { useAllGridDevices, parseStromTimestamp } from "../hooks/useDeviceData";
import { DEVICE_LOCATIONS } from "../constants/gridLocations";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getMyIdentity, isAlertForMe, phoneKey } from "../utils/myIdentity";
import { cleanSosText } from "../utils/place";
import {
  markNotificationsSeen, notifyNotificationsChanged, onNotificationsChanged, getCommunityActivity, CommunityActivity,
  READ_KEY, DISMISSED_KEY, NOTIFICATION_KEEP_DAYS, subscribeToMyActivity,
} from "../utils/notificationCenter";
import { onCommunitiesChanged } from "../utils/communities";
import { avatarColor, messageUser } from "../utils/chat";
import { showTabBar, tabBarScrollFor } from "../utils/tabBarScroll";
import { Avatar } from "../components/community/ui";
import { getHomeDeviceId } from "../utils/homePower";
import { F, useFresh, useFreshFonts } from "../theme/fresh";
import { FreshHeader, Title, useFreshMenu } from "../components/fresh";
import { SkeletonCards } from "../components/Skeleton";

const onTabScroll = tabBarScrollFor("Notifications");

// Stromers (communities) activity → notification cards
const STROMER_STYLE: Record<string, { icon: string; color: string }> = {
  post_new: { icon: "file-text", color: "#10BE7E" },
  post_alert: { icon: "alert-triangle", color: "#EF4444" },
  post_comment: { icon: "message-circle", color: "#3B82F6" },
  post_reply: { icon: "corner-down-right", color: "#8B5CF6" },
  post_like: { icon: "heart", color: "#EC4899" },
  community: { icon: "users", color: "#10BE7E" },
  emergency: { icon: "alert-triangle", color: "#C62828" },
  post_repost: { icon: "repeat", color: "#10BE7E" },
  post_save: { icon: "bookmark", color: "#F59E0B" },
  reel_like: { icon: "heart", color: "#EC4899" },
  reel_comment: { icon: "message-circle", color: "#3B82F6" },
  reel_reply: { icon: "corner-down-right", color: "#8B5CF6" },
  reel_repost: { icon: "repeat", color: "#10BE7E" },
  reel_save: { icon: "bookmark", color: "#F59E0B" },
  news_reply: { icon: "corner-down-right", color: "#8B5CF6" },
};



const getRelativeTime = (date: Date) => {
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60) return "Just now";
  const m = Math.floor(diff / 60); if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24); if (d < 7) return `${d}d ago`;
  return `${Math.floor(d / 7)}w ago`;
};

const getDateGroup = (date: Date) => {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return "Earlier";
};

// Pull coordinates out of the alert's data payload, or out of the Google Maps link inside the message text.
const extractCoords = (dbAlert: any, message: string) => {
  const meta = dbAlert.data || dbAlert.metadata || dbAlert.payload || {};
  const lat = meta.lat ?? meta.latitude;
  const lng = meta.lng ?? meta.longitude;
  if (typeof lat === "number" && typeof lng === "number") return { lat, lng };
  const match = message.match(/maps\.google\.com\/\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (match) return { lat: parseFloat(match[1]), lng: parseFloat(match[2]) };
  return null;
};

// Outage notifications are now built only from REAL outage times (history/<session>/last_seen,
// written by the power-watcher). v1 contained guessed times copied from the restore time, so it is dropped.
const OUTAGES_KEY = "strompulse_verified_outages_v2";
const OLD_OUTAGES_KEY = "strompulse_verified_outages_v1";
// Every notification is cleared once it is 2 weeks old
const NOTIFICATION_KEEP_MS = NOTIFICATION_KEEP_DAYS * 24 * 3600 * 1000;

// When a power-ON session ended (= when the outage started). Never guessed.
const sessionEndTime = (sessionKey: string, node: any): Date | null => {
  if (!node || typeof node !== "object") return null;
  const start = parseStromTimestamp(sessionKey);
  let end: Date | null = null;
  if (node.last_seen) end = parseStromTimestamp(node.last_seen);
  else if (node.ended_at) end = parseStromTimestamp(node.ended_at);
  else if (typeof node.durationSeconds === "number" && start) end = new Date(start.getTime() + node.durationSeconds * 1000);
  if (!end || !start || end.getTime() <= start.getTime()) return null;
  return end;
};

const stripLinks = (message: string) => cleanSosText(message);

const parseDbAlert = (dbAlert: any, isDarkMode: boolean) => {
  const type = dbAlert.type?.toLowerCase() || "";
  const title = dbAlert.title || "System Notification";
  const message = dbAlert.message || "";
  const createdAt = dbAlert.created_at ? new Date(dbAlert.created_at) : new Date();
  const meta = dbAlert.data || dbAlert.metadata || dbAlert.payload || {};

  let uiType = "general";
  let bg = isDarkMode ? "rgba(59,130,246,0.1)" : "#EFF6FF";
  let color = "#3B82F6";
  let icon = "bell";
  let senderName = meta.senderName || meta.sender_name || "";

  const isDelay = meta.kind === "delay" || (type.includes("emergency") && !title.toLowerCase().includes("sos"));
  const isCommunity = meta.kind === "community_added" || type.includes("community");
  if (isCommunity) {
    // "Taiwo added you to 👨‍👩‍👧 Family"
    uiType = "community"; bg = isDarkMode ? "rgba(139,92,246,0.15)" : "#F3E8FF"; color = "#8B5CF6"; icon = "users";
    if (!senderName) senderName = title.replace(/ added you to .*$/i, "").trim();
  } else if (isDelay) {
    uiType = "delay"; bg = isDarkMode ? "rgba(245,158,11,0.12)" : "#FEF3C7"; color = "#F59E0B"; icon = "clock";
    if (!senderName) senderName = title.replace(/^🚨\s*/, "").replace(/('s journey is delayed| hasn't arrived)$/i, "").trim();
  } else if (type.includes("emergency") || title.toLowerCase().includes("sos")) {
    uiType = "sos"; bg = isDarkMode ? "rgba(239,68,68,0.1)" : "#FEE2E2"; color = "#EF4444"; icon = "alert-circle";
    if (!senderName) senderName = title.replace(/^.*?(SOS alert from|SOS from)\s*/i, "").replace(/^🚨\s*/, "").trim();
  } else if (type.includes("journey_end")) {
    uiType = "journey_end"; bg = isDarkMode ? "rgba(16,190,126,0.1)" : "#ECFDF5"; color = "#10BE7E"; icon = "check-circle";
  } else if (type.includes("journey") || message.toLowerCase().includes("journey")) {
    uiType = "journey"; bg = isDarkMode ? "rgba(16,190,126,0.1)" : "#ECFDF5"; color = "#10BE7E"; icon = "navigation";
    if (!senderName) senderName = title.replace(/ started a journey$/i, "").trim();
  } else if (type.includes("location")) {
    uiType = "location"; bg = isDarkMode ? "rgba(59,130,246,0.1)" : "#EFF6FF"; color = "#3B82F6"; icon = "map-pin";
    if (!senderName) senderName = title.replace(/ shared their location$/i, "").trim();
  }

  return {
    id: dbAlert.id || `${title}-${createdAt.getTime()}`,
    type: uiType,
    category: "security",
    title,
    body: stripLinks(message),
    time: getRelativeTime(createdAt),
    dateGroup: getDateGroup(createdAt),
    isUnread: true,
    userColor: color,
    userBg: bg,
    icon,
    rawDate: createdAt,
    // Always the real sender's account id (never matched by name, so two people called "Tunde" can't get mixed up)
    senderId: dbAlert.user_id || dbAlert.sender_id || meta.senderId || null,
    senderName: senderName || "Contact",
    coords: extractCoords(dbAlert, message),
    groupName: meta.groupName || null,
    groupId: meta.groupId || null,
    recipientNames: Array.isArray(meta.recipientNames) ? meta.recipientNames : [],
    purpose: meta.purpose || null,
    // Set when the sender added their local security contact to SOS
    localSecurityPhone: meta.localSecurityPhone || null,
  };
};

const NotificationsScreen = ({ navigation }: any) => {
  const { isDarkMode } = useTheme();
  const T = useFresh();
  useFreshFonts();
  const menu = useFreshMenu(navigation);
  // Older parts of this screen read these two colours
  const theme = { textPrimary: T.ink, textSecondary: T.sub };

  const [activeTab, setActiveTab] = useState<"All" | "Information" | "Security" | "Electricity">("All");
  // A shorter list may not scroll at all, so changing the filter brings the tab bar back
  useEffect(() => showTabBar(), [activeTab]);
  const [communityActivity, setCommunityActivity] = useState<CommunityActivity[]>([]);
  // Electricity alerts are only for the device covering the home address pinned on the Electricity tab
  // (undefined = still loading, null = no home pinned → no electricity notifications)
  const [homeDeviceId, setHomeDeviceId] = useState<string | null | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [supabaseAlerts, setSupabaseAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [persistedOutages, setPersistedOutages] = useState<any[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [isStorageLoaded, setIsStorageLoaded] = useState(false);
  const [missingPhone, setMissingPhone] = useState(false);
  const [myPhoneKey, setMyPhoneKey] = useState<string>("");

  const { devices, loading: devicesLoading } = useAllGridDevices();


  // Everything about my Stromers communities: new posts, comments, replies, pushes received
  const refreshCommunityActivity = useCallback(async (force = false) => {
    try { setCommunityActivity(await getCommunityActivity(force)); } catch {}
  }, []);

  // Someone liked / commented / reposted / saved something of mine → it appears straight away
  useEffect(() => subscribeToMyActivity(() => refreshCommunityActivity(true)), [refreshCommunityActivity]);

  useEffect(() => {
    const offA = onNotificationsChanged(() => refreshCommunityActivity());
    const offB = onCommunitiesChanged(() => refreshCommunityActivity(true));
    return () => { offA(); offB(); };
  }, [refreshCommunityActivity]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshCommunityActivity(true);
    setRefreshing(false);
  };

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(OUTAGES_KEY),
      AsyncStorage.getItem("strompulse_dismissed_alerts"),
      AsyncStorage.getItem("strompulse_read_alerts"),
    ]).then(([outageData, dismissedData, readData]) => {
      if (outageData) setPersistedOutages(JSON.parse(outageData));
      if (dismissedData) setDismissedIds(new Set(JSON.parse(dismissedData)));
      if (readData) setReadIds(new Set(JSON.parse(readData)));
      setIsStorageLoaded(true);
    });
    AsyncStorage.removeItem(OLD_OUTAGES_KEY).catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      let alertSubscription: any = null;

      // Only alerts addressed to MY phone number (and not sent by me) are shown.
      // The database enforces the same rule (see alerts_recipients_only.sql); this is a second safety net.
      const start = async () => {
        const me = await getMyIdentity();
        if (!isMounted) return;
        setMissingPhone(!!me.userId && !me.phoneKey);
        setMyPhoneKey(me.phoneKey || "");

        // Subscribe FIRST so no time-sensitive SOS insert is missed while the initial fetch runs
        alertSubscription = supabase
          .channel(`alerts-${me.userId || "anon"}`)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "alerts" }, (payload) => {
            if (!isMounted || !isAlertForMe(payload.new, me)) return;
            const parsed = parseDbAlert(payload.new, isDarkMode);
            setSupabaseAlerts((prev) => (prev.some((a) => a.id === parsed.id) ? prev : [parsed, ...prev]));
          })
          .subscribe();

        const { data, error } = await supabase
          .from("alerts")
          .select("*")
          .gte("created_at", new Date(Date.now() - NOTIFICATION_KEEP_MS).toISOString())
          .order("created_at", { ascending: false })
          .limit(100);
        if (!error && data && isMounted) {
          setSupabaseAlerts(data.filter((a) => isAlertForMe(a, me)).slice(0, 40).map((a) => parseDbAlert(a, isDarkMode)));
        }
        if (isMounted) setLoading(false);
      };
      start().catch(() => { if (isMounted) setLoading(false); });

      refreshCommunityActivity(true);
      getHomeDeviceId().then((id) => { if (isMounted) setHomeDeviceId(id); }).catch(() => { if (isMounted) setHomeDeviceId(null); });

      // Viewing this tab clears the badge (and the app-icon badge)
      markNotificationsSeen();

      return () => {
        isMounted = false;
        markNotificationsSeen();
        if (alertSubscription) supabase.removeChannel(alertSubscription);
      };
    }, [isDarkMode])
  );

  useEffect(() => {
    if (!isStorageLoaded || devicesLoading || devices.length === 0) return;
    setPersistedOutages((prev) => {
      const stored = [...prev];
      let hasChanges = false;

      devices.forEach((device) => {
        if (device.history) {
          // Every session that has a real end time = one outage, at that exact time
          Object.keys(device.history).forEach((sessionStart) => {
            const outageTime = sessionEndTime(sessionStart, device.history[sessionStart]);
            if (!outageTime) return;
            const outageId = `outage-hist-${device.id}-${sessionStart}`;
            const existing = stored.find((e) => e.id === outageId);
            if (!existing) {
              stored.push({ id: outageId, deviceId: device.id, type: "outage", rawDate: outageTime.toISOString() });
              hasChanges = true;
            } else if (existing.rawDate !== outageTime.toISOString()) {
              existing.rawDate = outageTime.toISOString();
              hasChanges = true;
            }
          });
        }
        if (!device.isOnline && device.connectionState === "offline") {
          // Outage happening right now: it started at the device's last heartbeat
          const lastSeen = parseStromTimestamp(device.updated_at) || new Date();
          const liveId = `outage-live-${device.id}-${device.updated_at}`;
          // Skip if the watcher already recorded this same outage in history
          const alreadyRecorded = stored.some((e) => e.deviceId === device.id && e.id.startsWith("outage-hist-") && Math.abs(new Date(e.rawDate).getTime() - lastSeen.getTime()) < 2 * 60 * 1000);
          if (!alreadyRecorded && !stored.some((e) => e.id === liveId)) {
            stored.push({ id: liveId, deviceId: device.id, type: "outage", rawDate: lastSeen.toISOString() });
            hasChanges = true;
          }
        }
      });

      const validStored = stored.filter((item) => {
        if (item.id.startsWith("outage-live-")) {
          const liveDev = devices.find((d) => d.id === item.deviceId);
          // Power is back (the history entry now carries the real time), or the watcher already recorded it
          if (liveDev && liveDev.isOnline) { hasChanges = true; return false; }
          const dup = stored.some((e) => e.deviceId === item.deviceId && e.id.startsWith("outage-hist-") && Math.abs(new Date(e.rawDate).getTime() - new Date(item.rawDate).getTime()) < 2 * 60 * 1000);
          if (dup) { hasChanges = true; return false; }
        }
        return true;
      });

      if (hasChanges) {
        const sorted = validStored.filter((o) => Date.now() - new Date(o.rawDate).getTime() < NOTIFICATION_KEEP_MS).sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime()).slice(0, 100);
        AsyncStorage.setItem(OUTAGES_KEY, JSON.stringify(sorted));
        return sorted;
      }
      return prev;
    });
  }, [devices, devicesLoading, isStorageLoaded]);

  const derivedPowerAlerts = useMemo(() => {
    const alerts: any[] = [];
    const now = Date.now();
    if (!homeDeviceId) return alerts;
    devices.forEach((device) => {
      if (device.id !== homeDeviceId) return;
      const meta = (DEVICE_LOCATIONS as any)[device.id] || { name: device.id, type: "area" };
      if (device.history) {
        Object.keys(device.history).forEach((key) => {
          const restoredDate = parseStromTimestamp(key);
          if (!restoredDate) return;
          alerts.push({
            id: `power-restored-${device.id}-${key}`, deviceId: device.id, areaName: meta.name,
            type: "restored", category: "electricity",
            title: `Power restored • ${meta.name}`,
            body: `Power is back on in ${meta.name}.`,
            time: getRelativeTime(restoredDate), dateGroup: getDateGroup(restoredDate),
            isUnread: now - restoredDate.getTime() < 15 * 60 * 1000,
            userColor: "#10BE7E", userBg: isDarkMode ? "rgba(16,190,126,0.15)" : "#ECFDF5", icon: "zap", rawDate: restoredDate,
          });
        });
      }
    });
    persistedOutages.filter((o) => o.deviceId === homeDeviceId).forEach((outage) => {
      const meta = (DEVICE_LOCATIONS as any)[outage.deviceId] || { name: outage.deviceId, type: "area" };
      const outageDate = new Date(outage.rawDate);
      alerts.push({
        id: outage.id, deviceId: outage.deviceId, areaName: meta.name,
        type: "outage", category: "electricity",
        title: `Power outage • ${meta.name}`,
        body: `Power went off in ${meta.name} at ${outageDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.`,
        time: getRelativeTime(outageDate), dateGroup: getDateGroup(outageDate),
        isUnread: now - outageDate.getTime() < 15 * 60 * 1000,
        userColor: "#EF4444", userBg: isDarkMode ? "rgba(239,68,68,0.15)" : "#FEE2E2", icon: "zap-off", rawDate: outageDate,
      });
    });
    return alerts;
  }, [devices, persistedOutages, isDarkMode, homeDeviceId]);

  const stromerItems = useMemo(() => communityActivity.map((a) => {
    const d = new Date(a.createdAt);
    const style = STROMER_STYLE[a.kind] || STROMER_STYLE.community;
    return {
      id: a.id,
      type: `stromer_${a.kind}`,
      category: "stromers",
      title: a.title,
      body: a.body,
      time: getRelativeTime(d),
      dateGroup: getDateGroup(d),
      isUnread: Date.now() - d.getTime() < 3 * 24 * 3600 * 1000,
      userColor: style.color,
      userBg: `${style.color}22`,
      icon: style.icon,
      rawDate: d,
      postId: a.postId,
      newsId: a.newsId,
      reelId: a.reelId || null,
      communityId: a.communityId,
      communityName: a.communityName,
      actorName: a.actorName,
      actorId: a.actorId || null,
      senderName: a.actorName || "Stromer",
      recipientNames: [],
    };
  }), [communityActivity]);

  const finalNotifications = useMemo(() => {
    // Notifications clear themselves after 2 weeks
    const oldest = Date.now() - NOTIFICATION_KEEP_MS;
    return [...supabaseAlerts, ...stromerItems, ...derivedPowerAlerts]
      .filter((item) => !dismissedIds.has(item.id) && new Date(item.rawDate || 0).getTime() >= oldest)
      .map((item) => ({ ...item, isUnread: readIds.has(item.id) ? false : item.isUnread }))
      .sort((a, b) => new Date(b.rawDate || 0).getTime() - new Date(a.rawDate || 0).getTime());
  }, [supabaseAlerts, stromerItems, derivedPowerAlerts, dismissedIds, readIds]);

  // Big box: always shown on All/Security — latest SOS + latest journey share, or an empty state
  const activeSosAlert = finalNotifications.find((n) => n.type === "sos");
  const activeJourneyAlert = finalNotifications.find((n) => n.type === "journey");
  const showFeatured = activeTab === "All" || activeTab === "Security";

  const standardNotifications = finalNotifications.filter((item) => {
    if (showFeatured && activeSosAlert && item.id === activeSosAlert.id) return false;
    if (showFeatured && activeJourneyAlert && item.id === activeJourneyAlert.id) return false;
    if (activeTab === "All") return true;
    if (activeTab === "Security") return item.category === "security";
    if (activeTab === "Information") return item.category === "stromers";
    return item.category === "electricity";
  });

  const unreadCounts = useMemo(() => ({
    All: finalNotifications.filter((n) => n.isUnread).length,
    Information: finalNotifications.filter((n) => n.isUnread && n.category === "stromers").length,
    Security: finalNotifications.filter((n) => n.isUnread && n.category === "security").length,
    Electricity: finalNotifications.filter((n) => n.isUnread && n.category === "electricity").length,
  }), [finalNotifications]);

  const groupedNotifs = standardNotifications.reduce((acc, current) => {
    const group = current.dateGroup || "Today";
    if (!acc[group]) acc[group] = [];
    acc[group].push(current);
    return acc;
  }, {} as Record<string, any[]>);

  const formatCount = (count: number) => (count > 99 ? "99+" : `${count}`);

  useEffect(() => {
    const unsubscribe = navigation.addListener("blur", () => {
      if (finalNotifications.length === 0) return;
      setReadIds((prev) => {
        const next = new Set(prev);
        let changed = false;
        finalNotifications.forEach((n) => { if (!next.has(n.id)) { next.add(n.id); changed = true; } });
        if (changed) AsyncStorage.setItem(READ_KEY, JSON.stringify([...next])).then(notifyNotificationsChanged);
        return next;
      });
    });
    return unsubscribe;
  }, [navigation, finalNotifications]);

  const handleDismissSos = async (id: string) => {
    const newDismissed = new Set(dismissedIds); newDismissed.add(id); setDismissedIds(newDismissed);
    const newRead = new Set(readIds); newRead.add(id); setReadIds(newRead);
    await AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify([...newDismissed]));
    await AsyncStorage.setItem(READ_KEY, JSON.stringify([...newRead]));
    notifyNotificationsChanged();
  };

  // "Track Journey" → live journey map · "View Location" on SOS → emergency live-location map
  const openTracking = (item: any, mode: "journey" | "sos" | "location") => {
    if (mode === "journey" && !item.senderId) {
      Alert.alert("Journey unavailable", `We couldn't find ${item.senderName}'s live journey.`);
      return;
    }
    if (mode !== "journey" && !item.coords && !item.senderId) {
      Alert.alert("Location not shared", `${item.senderName} didn't include a location with this alert. Try calling them directly.`);
      return;
    }
    // Opening it counts as reading it
    setReadIds((prev) => {
      if (prev.has(item.id)) return prev;
      const next = new Set(prev); next.add(item.id);
      AsyncStorage.setItem(READ_KEY, JSON.stringify([...next])).then(notifyNotificationsChanged);
      return next;
    });
    navigation.navigate("LiveTrackingScreen", {
      mode,
      senderName: item.senderName,
      senderId: item.senderId,
      initialLat: item.coords?.lat,
      initialLng: item.coords?.lng,
      alertTime: item.rawDate ? new Date(item.rawDate).toISOString() : undefined,
      alertMessage: item.body,
      groupName: item.groupName,
      recipientNames: item.recipientNames,
      purpose: item.purpose,
    });
  };

  // True when I received this SOS as the sender's local security contact
  const isLocalSecurityForItem = (item: any) =>
    !!myPhoneKey && !!item.localSecurityPhone && phoneKey(item.localSecurityPhone) === myPhoneKey;

  const LocalSecurityTag = ({ item }: any) => isLocalSecurityForItem(item) ? (
    <XStack alignSelf="flex-start" alignItems="center" gap={5} marginTop={6} backgroundColor={isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5"} paddingHorizontal={8} paddingVertical={4} borderRadius={8}>
      <Feather name="shield" size={10} color="#10BE7E" />
      <TText fontSize={10.5} fontFamily={F.b} color={T.accentText}>You're {item.senderName.split(" ")[0]}'s local security contact</TText>
    </XStack>
  ) : null;

  const sharedWithText = (item: any) => {
    if (item.type === "community") return null; // the title already names the community
    const n = item.recipientNames?.length || 0;
    if (item.groupName) return `Shared with ${item.groupName}${n ? ` · ${n} people` : ""}`;
    if (n > 1) return `Also sent to ${n - 1} other${n - 1 === 1 ? "" : "s"}`;
    return null;
  };

  const TABS = ["All", "Information", "Security", "Electricity"] as const;

  const renderSegmentedControl = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 8, paddingBottom: 16 }}>
      {TABS.map((tab) => {
        const isActive = activeTab === tab;
        const unreadCount = unreadCounts[tab];
        return (
          <TouchableOpacity key={tab} activeOpacity={0.85} onPress={() => setActiveTab(tab)}>
            <XStack height={38} paddingHorizontal={16} borderRadius={19} alignItems="center" gap={6}
              backgroundColor={isActive ? T.primary : T.card} borderWidth={isActive ? 0 : 1} borderColor={T.line}>{(isActive) && <GradientFill radius={19} />}
              <TText fontFamily={isActive ? F.b : F.m} fontSize={13} color={isActive ? T.onPrimary : T.ink}>{tab}</TText>
              {unreadCount > 0 && (
                <YStack minWidth={18} height={18} borderRadius={9} backgroundColor={T.danger} justifyContent="center" alignItems="center" paddingHorizontal={4}>
                  <TText color="#FFFFFF" fontSize={9.5} fontFamily={F.b}>{formatCount(unreadCount)}</TText>
                </YStack>
              )}
            </XStack>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );

  const renderCardIcon = (item: any) => {
    if (item.type === "journey" || (item.category === "stromers" && item.actorName)) {
      const letter = (item.category === "stromers" ? item.actorName : item.senderName || "?").charAt(0).toUpperCase();
      return (
        <YStack position="relative" marginRight={12}>
          <Avatar name={(item.category === "stromers" ? item.actorName : item.senderName) || letter} userId={item.category === "stromers" ? item.actorId : item.senderId} size={46} />
          <YStack position="absolute" bottom={-2} right={-2} width={20} height={20} borderRadius={10} backgroundColor={item.category === "stromers" ? item.userColor : T.card} justifyContent="center" alignItems="center" borderWidth={2} borderColor={T.card}>
            <Feather name={item.category === "stromers" ? item.icon : "navigation"} size={9} color={item.category === "stromers" ? "#FFFFFF" : T.accent} />
          </YStack>
        </YStack>
      );
    }
    return (
      <YStack marginRight={12}>
        <YStack width={46} height={46} borderRadius={23} backgroundColor={item.userBg} justifyContent="center" alignItems="center">
          <Feather name={item.icon} size={20} color={item.userColor} />
        </YStack>
      </YStack>
    );
  };

  const ActionPill = ({ label, color, onPress, icon, solid }: any) => (
    <TouchableOpacity onPress={onPress}>
      <XStack paddingHorizontal={14} height={34} borderRadius={17} borderWidth={solid ? 0 : 1} borderColor={color} backgroundColor={solid ? color : "transparent"} alignSelf="flex-start" marginTop={12} alignItems="center" gap={6}>
        {solid && (color === T.accent || color === "#10BE7E") && <GradientFill radius={17} />}
        {icon && <Feather name={icon} size={12} color={solid ? "#FFFFFF" : color} />}
        <TText fontFamily={F.b} fontSize={12} color={solid ? "#FFFFFF" : color}>{label}</TText>
      </XStack>
    </TouchableOpacity>
  );

  const markRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev); next.add(id);
      AsyncStorage.setItem(READ_KEY, JSON.stringify([...next])).then(notifyNotificationsChanged);
      return next;
    });
  };

  const openStromerItem = (item: any) => {
    markRead(item.id);
    if (item.reelId) navigation.navigate("ReelsScreen", { tab: "reels", reelId: item.reelId });
    else if (item.newsId) navigation.navigate("NewsDetailScreen", { newsId: item.newsId, toComments: item.type !== "stromer_emergency" });
    else if (item.postId) navigation.navigate("PostDetailScreen", { postId: item.postId });
    else if (item.communityId) navigation.navigate("CommunityDetailScreen", { communityId: item.communityId, name: item.communityName });
    else navigation.navigate("MainTabs", { screen: "Information" }, { pop: true });
  };

  const showInitialLoader = loading && supabaseAlerts.length === 0 && derivedPowerAlerts.length === 0 && stromerItems.length === 0;

  const FeaturedLabel = ({ color, bg, text, round, icon }: any) => (
    <XStack alignItems="center" gap={8}>
      <YStack width={28} height={28} borderRadius={round ? 14 : 9} backgroundColor={bg} justifyContent="center" alignItems="center">
        {icon ? <Feather name={icon} size={13} color={color === "#FFFFFF" ? "#FFFFFF" : color} /> : <TText fontSize={8} fontFamily={F.b} color={color}>SOS</TText>}
      </YStack>
      <TText color={bg === T.danger || bg === T.accent ? (bg === T.danger ? T.danger : T.accentText) : (color === "#FFFFFF" ? T.ink : color)} fontSize={11} fontFamily={F.b} letterSpacing={0.8}>{text}</TText>
    </XStack>
  );

  return (
    <YStack flex={1} backgroundColor={T.page}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <TabSafeArea>
        <FreshHeader onMenu={menu.open} />

        <YStack paddingHorizontal={18}>
          <Title top={6} size={26}>Notifications</Title>
        </YStack>

        {renderSegmentedControl()}

        {missingPhone && (
          <TouchableOpacity onPress={() => navigation.navigate("LinkPhone")} style={{ marginHorizontal: 18, marginBottom: 14 }}>
            <XStack backgroundColor={isDarkMode ? "rgba(245,158,11,0.12)" : "#FEF3C7"} borderRadius={20} padding={14} alignItems="center" gap={10}>
              <Feather name="alert-circle" size={16} color="#F59E0B" />
              <TText flex={1} fontFamily={F.m} fontSize={12.5} color={T.ink}>Verify your phone number so your contacts' SOS and journey alerts can reach you. Tap to add it.</TText>
            </XStack>
          </TouchableOpacity>
        )}

        <ScrollBox
          showsVerticalScrollIndicator
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 130 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.accent} colors={[T.accent]} />}
          onScroll={onTabScroll}
          scrollIndicatorInsets={{ top: 6, bottom: 124 }}
          scrollEventThrottle={16}
        >
          {showFeatured && (
            // SOS + journey banner: kept large because these alerts matter most
            <YStack backgroundColor={T.card} borderRadius={26} marginBottom={18} borderWidth={1.5} borderColor={activeSosAlert ? T.danger : activeJourneyAlert ? T.accent : T.line} overflow="hidden" {...T.shadow}>
              {/* --- SOS --- */}
              {activeSosAlert ? (
                <YStack paddingHorizontal={17} paddingVertical={17} backgroundColor={isDarkMode ? "rgba(239,68,68,0.06)" : "#FFF7F6"}>
                  <XStack alignItems="center" gap={13}>
                    <YStack width={46} height={46} borderRadius={15} backgroundColor={T.danger} justifyContent="center" alignItems="center">
                      <TText fontSize={13} fontFamily={F.b} color="#FFFFFF">SOS</TText>
                    </YStack>
                    <YStack flex={1}>
                      <TText fontSize={11.5} fontFamily={F.b} color={T.danger} letterSpacing={0.6} numberOfLines={1}>EMERGENCY · {activeSosAlert.time.toUpperCase()}</TText>
                      <TText fontSize={17} fontFamily={F.b} color={T.ink} numberOfLines={2} lineHeight={22}>{activeSosAlert.title}</TText>
                    </YStack>
                    <TouchableOpacity onPress={() => handleDismissSos(activeSosAlert.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Feather name="x" size={20} color={T.sub} />
                    </TouchableOpacity>
                  </XStack>
                  <TText fontSize={14} fontFamily={F.r} color={T.sub} lineHeight={20} numberOfLines={3} marginTop={10}>{activeSosAlert.body}</TText>
                  {!!sharedWithText(activeSosAlert) && (
                    <TText fontSize={12} fontFamily={F.m} color={T.sub} marginTop={5} numberOfLines={1}>{sharedWithText(activeSosAlert)}</TText>
                  )}
                  <LocalSecurityTag item={activeSosAlert} />
                  <XStack marginTop={14} gap={9}>
                    <TouchableOpacity onPress={() => openTracking(activeSosAlert, "sos")}>
                      <XStack backgroundColor={T.danger} borderRadius={21} height={42} paddingHorizontal={18} alignItems="center" gap={6}>
                        <Feather name="map-pin" size={15} color="#FFFFFF" />
                        <TText fontSize={14} fontFamily={F.b} color="#FFFFFF">View location</TText>
                      </XStack>
                    </TouchableOpacity>
                    {!!activeSosAlert.senderId && (
                      <TouchableOpacity onPress={() => messageUser(navigation, activeSosAlert.senderId, activeSosAlert.senderName)}>
                        <XStack borderRadius={21} height={42} paddingHorizontal={15} alignItems="center" gap={6} borderWidth={1.2} borderColor={T.danger}>
                          <Feather name="message-circle" size={15} color={T.danger} />
                          <TText fontSize={14} fontFamily={F.b} color={T.danger}>Message</TText>
                        </XStack>
                      </TouchableOpacity>
                    )}
                  </XStack>
                </YStack>
              ) : (
                <XStack paddingHorizontal={17} paddingVertical={13} alignItems="center" gap={10}>
                  <YStack width={28} height={28} borderRadius={9} backgroundColor={T.dangerSoft} justifyContent="center" alignItems="center">
                    <TText fontSize={8} fontFamily={F.b} color={T.danger}>SOS</TText>
                  </YStack>
                  <TText flex={1} fontSize={13} fontFamily={F.m} color={T.sub} numberOfLines={1}>No SOS alerts right now</TText>
                </XStack>
              )}

              <YStack height={1} backgroundColor={T.line} />

              {/* --- Journey share --- */}
              {activeJourneyAlert ? (
                <YStack paddingHorizontal={17} paddingVertical={17}>
                  <XStack alignItems="center" gap={13}>
                    <YStack width={46} height={46} borderRadius={23} justifyContent="center" alignItems="center" overflow="hidden">
                      <GradientFill radius={23} />
                      <Feather name="navigation" size={19} color="#FFFFFF" />
                    </YStack>
                    <YStack flex={1}>
                      <TText fontSize={11.5} fontFamily={F.b} color={T.accentText} letterSpacing={0.6} numberOfLines={1}>JOURNEY SHARE · {activeJourneyAlert.time.toUpperCase()}</TText>
                      <TText fontSize={17} fontFamily={F.b} color={T.ink} numberOfLines={2} lineHeight={22}>{activeJourneyAlert.title}</TText>
                    </YStack>
                    <TouchableOpacity onPress={() => handleDismissSos(activeJourneyAlert.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Feather name="x" size={20} color={T.sub} />
                    </TouchableOpacity>
                  </XStack>
                  <TText fontSize={14} fontFamily={F.r} color={T.sub} lineHeight={20} numberOfLines={3} marginTop={10}>{activeJourneyAlert.body}</TText>
                  {!!sharedWithText(activeJourneyAlert) && (
                    <TText fontSize={12} fontFamily={F.m} color={T.sub} marginTop={5} numberOfLines={1}>{sharedWithText(activeJourneyAlert)}</TText>
                  )}
                  <XStack marginTop={14} gap={9}>
                    <TouchableOpacity onPress={() => openTracking(activeJourneyAlert, "journey")}>
                      <XStack borderRadius={21} height={42} paddingHorizontal={18} alignItems="center" gap={6} overflow="hidden">
                        <GradientFill radius={21} />
                        <Feather name="navigation" size={15} color="#FFFFFF" />
                        <TText fontSize={14} fontFamily={F.b} color="#FFFFFF">Follow journey</TText>
                      </XStack>
                    </TouchableOpacity>
                    {!!activeJourneyAlert.senderId && (
                      <TouchableOpacity onPress={() => messageUser(navigation, activeJourneyAlert.senderId, activeJourneyAlert.senderName)}>
                        <XStack borderRadius={21} height={42} paddingHorizontal={15} alignItems="center" gap={6} borderWidth={1.2} borderColor={T.accent}>
                          <Feather name="message-circle" size={15} color={T.accentText} />
                          <TText fontSize={14} fontFamily={F.b} color={T.accentText} numberOfLines={1}>Message {String(activeJourneyAlert.senderName || "them").split(" ")[0]}</TText>
                        </XStack>
                      </TouchableOpacity>
                    )}
                  </XStack>
                </YStack>
              ) : (
                <XStack paddingHorizontal={17} paddingVertical={13} alignItems="center" gap={10}>
                  <YStack width={28} height={28} borderRadius={14} backgroundColor={T.accentSoft} justifyContent="center" alignItems="center">
                    <Feather name="navigation" size={12} color={T.accentText} />
                  </YStack>
                  <TText flex={1} fontSize={13} fontFamily={F.m} color={T.sub} numberOfLines={1}>No journeys shared with you</TText>
                </XStack>
              )}
            </YStack>
          )}

          {showInitialLoader ? (
            <YStack marginTop={12}><SkeletonCards count={5} /></YStack>
          ) : Object.keys(groupedNotifs).length === 0 && !showFeatured ? (
            <YStack alignItems="center" marginTop={50} paddingHorizontal={20}>
              {activeTab === "Electricity" && devicesLoading ? <YStack alignSelf="stretch" marginHorizontal={-20} marginTop={-38}><SkeletonCards count={5} /></YStack> : (
                <>
                  <YStack width={72} height={72} borderRadius={36} backgroundColor={T.accentSoft} justifyContent="center" alignItems="center" marginBottom={14}>
                    <Feather name={activeTab === "Information" ? "users" : "bell-off"} size={28} color={T.accentText} />
                  </YStack>
                  <TText fontFamily={F.b} fontSize={16} color={T.ink} marginBottom={4}>
                    {activeTab === "Information" ? "Nothing from your communities yet" : activeTab === "Electricity" && homeDeviceId === null ? "Pin your home address" : "No notifications yet"}
                  </TText>
                  <TText fontFamily={F.r} fontSize={13} color={T.sub} textAlign="center" lineHeight={19}>
                    {activeTab === "Information"
                      ? "New posts in the communities you're in, and comments or replies on your posts, show up here."
                      : activeTab === "Electricity" && homeDeviceId === null
                      ? "Power outage and restoration alerts are for your home area. Add your home address on the Electricity tab to get them."
                      : "You're all caught up."}
                  </TText>
                  {activeTab === "Electricity" && homeDeviceId === null && (
                    <TouchableOpacity onPress={() => navigation.navigate("MainTabs", { screen: "Electricity" }, { pop: true })} style={{ marginTop: 16 }}>
                      <XStack height={46} paddingHorizontal={20} borderRadius={23} alignItems="center" gap={8}>
                        <GradientFill radius={23} />
                        <Feather name="home" size={15} color="#FFFFFF" />
                        <TText fontFamily={F.b} fontSize={13.5} color="#FFFFFF">Add home address</TText>
                      </XStack>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </YStack>
          ) : (
            ["Today", "Yesterday", "Earlier"].filter((key) => groupedNotifs[key]).map((groupKey) => (
              <YStack key={groupKey} marginBottom={18}>
                <Title top={4} size={17}>{groupKey}</Title>
                {groupedNotifs[groupKey].map((item: any) => {
                  const isStromer = item.category === "stromers";
                  return (
                    <TouchableOpacity key={item.id} activeOpacity={isStromer ? 0.85 : 1} disabled={!isStromer} onPress={() => openStromerItem(item)}>
                      <XStack backgroundColor={T.card} borderRadius={24} padding={14} marginBottom={10} alignItems="flex-start" opacity={item.isUnread ? 1 : (isDarkMode ? 0.62 : 0.6)} {...T.shadow}>
                        {renderCardIcon(item)}
                        <YStack flex={1} marginTop={1}>
                          <XStack justifyContent="space-between" alignItems="center" marginBottom={3}>
                            <TText fontSize={14.5} fontFamily={F.b} color={T.ink} flex={1} marginRight={8} numberOfLines={isStromer ? 2 : 1}>{item.title}</TText>
                            <TText fontSize={11.5} fontFamily={F.m} color={T.sub}>{item.time}</TText>
                          </XStack>
                          <TText fontSize={13} fontFamily={F.r} color={T.sub} lineHeight={19} paddingRight={4} numberOfLines={isStromer ? 3 : undefined}>{item.body}</TText>

                          {!!sharedWithText(item) && <TText fontSize={11.5} fontFamily={F.m} color={T.sub} marginTop={4}>{sharedWithText(item)}</TText>}
                          {isStromer && !!item.communityName && (
                            <XStack alignItems="center" gap={5} marginTop={6}>
                              <Feather name="map-pin" size={11} color={T.accentText} />
                              <TText fontSize={11.5} fontFamily={F.m} color={T.accentText} numberOfLines={1}>{item.communityName}</TText>
                            </XStack>
                          )}
                          {item.type === "sos" && <LocalSecurityTag item={item} />}
                          {isStromer && (
                            <ActionPill
                              label={item.newsId ? (item.type === "stromer_emergency" ? "Read more" : "Reply") : item.postId ? (item.type === "stromer_post_comment" || item.type === "stromer_post_reply" ? "Reply" : "View post") : "Open"}
                              icon={item.type === "stromer_emergency" ? "alert-triangle" : item.postId || item.newsId ? "message-circle" : "users"}
                              color={item.userColor}
                              solid
                              onPress={() => openStromerItem(item)}
                            />
                          )}
                          {item.type === "community" && <ActionPill label="View group" icon="users" color="#8B5CF6" solid onPress={() => {
                            markRead(item.id);
                            navigation.navigate("CommunitiesScreen");
                          }} />}
                          {item.type === "journey" && (
                            <XStack gap={8}>
                              <ActionPill label="Follow the journey" icon="navigation" color={T.accent} solid onPress={() => openTracking(item, "journey")} />
                              {!!item.senderId && <ActionPill label="Message" icon="message-circle" color={T.accentText} onPress={() => messageUser(navigation, item.senderId, item.senderName)} />}
                            </XStack>
                          )}
                          {item.type === "delay" && <ActionPill label="View location" icon="clock" color="#F59E0B" solid onPress={() => openTracking(item, "journey")} />}
                          {item.type === "journey_end" && <ActionPill label="View journey" icon="flag" color={T.accentText} onPress={() => openTracking(item, "journey")} />}
                          {item.type === "location" && <ActionPill label="View location" icon="map-pin" color="#3B82F6" onPress={() => openTracking(item, "location")} />}
                          {item.type === "sos" && <ActionPill label="View location" icon="alert-triangle" color={T.danger} solid onPress={() => openTracking(item, "sos")} />}
                          {(item.type === "outage" || item.type === "restored") && (
                            <ActionPill label="View status" color={item.type === "restored" ? T.accentText : item.userColor} onPress={() => navigation.navigate("CommunityZonesScreen", { areaId: item.deviceId, areaName: item.areaName })} />
                          )}
                        </YStack>
                        {item.isUnread && <YStack width={9} height={9} borderRadius={5} backgroundColor={T.accent} alignSelf="center" marginLeft={8} />}
                      </XStack>
                    </TouchableOpacity>
                  );
                })}
              </YStack>
            ))
          )}
        </ScrollBox>
      </TabSafeArea>
      {menu.element}
    </YStack>
  );
};

export default NotificationsScreen;
