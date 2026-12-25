import React, { useState, useEffect } from "react";
import { Platform, Alert, StyleSheet, Modal, StatusBar } from "react-native";
import TabFillIcon, { TabShape } from "../components/TabFillIcon";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import { XStack, YStack, Text as TText } from "tamagui";
import { ShieldCheck, Lightning, Newspaper, Bell, ChatCircleDots } from "phosphor-react-native";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { useTheme } from "../theme/ThemeContext";
import * as Notifications from "expo-notifications";
import { useNavigation } from "@react-navigation/native";
import { useAllGridDevices } from "../hooks/useDeviceData";
import { useUnreadNotificationCount, recordCommunityPush } from "../utils/notificationCenter";
import { useChatUnreadTotal } from "../utils/chat";
import { ensureSupabaseSession } from "../utils/sessionGuard";
import { syncHomePowerSubscription } from "../utils/homePower";
import { publishSavedProfilePhotoIfNeeded } from "../utils/profilePhoto";
import { startPresence } from "../utils/presence";
import { markContactBannerSeen } from "../components/ContactAlertBanner";
import AuthService from "../services/authService";
import { tabBarHidden, onTabFocus } from "../utils/tabBarScroll";

import AuthNavigator from "./AuthNavigator";

// --- PUSH NOTIFICATIONS ---
import { registerForPushNotificationsAsync } from "../utils/pushRegistration";

// --- TAB SCREENS ---
import SafetyScreen from "../screens/SafetyScreen";
import ElectricityScreen from "../screens/ElectricityScreen"; 
import CommunityHubScreen from "../screens/CommunityHubScreen";
import NotificationsScreen from "../screens/NotificationsScreen"; 
import ProfileScreen from "../screens/ProfileScreen";

// --- STACK SCREENS ---
import JourneyShareScreen from "../screens/JourneyShareScreen";
import ContactsScreen from "../screens/ContactsScreen";
import SafetySettingsScreen from "../screens/SafetySettingsScreen";
import PlaceDetailScreen from "../screens/PlaceDetailScreen";
import EditProfileScreen from "../screens/EditProfileScreen";
import AboutScreen from "../screens/AboutScreen";
import RequestDeviceScreen from "../screens/RequestDeviceScreen";
import SensorRequestScreen from "../screens/SensorRequestScreen";
import StrompulseFeaturesScreen from "../screens/StrompulseFeaturesScreen";
import CommunityZonesScreen from "../screens/CommunityZonesScreen";
import LinkPhoneScreen from "../screens/LinkPhoneScreen";
import LinkEmailScreen from "../screens/LinkEmailScreen";
import { accountNeedsPhone } from "../utils/myIdentity";
import LiveTrackingScreen from "../screens/LiveTrackingScreen";
import EmergencyMapScreen from "../screens/EmergencyMapScreen";
import EmergencyDirectionScreen from "../screens/EmergencyDirectionScreen";

// --- NEW SAFETY SUB-SCREENS ---
import SafetyToolsScreen from "../screens/SafetyToolsScreen";
import SafetyTipsScreen from "../screens/SafetyTipsScreen";
import CommunitiesScreen from "../screens/CommunitiesScreen";
import SafetyAnalyticsScreen from "../screens/SafetyAnalyticsScreen";

// --- CHAT ---
import ChatListScreen from "../screens/ChatListScreen";
import ChatScreen from "../screens/ChatScreen";
import NewChatScreen from "../screens/NewChatScreen";

// --- STROMER COMMUNITIES ---
import CommunitySearchScreen from "../screens/CommunitySearchScreen";
import CommunityDetailScreen from "../screens/CommunityDetailScreen";
import CreatePostScreen from "../screens/CreatePostScreen";
import PostDetailScreen from "../screens/PostDetailScreen";
import StromerGuidelinesScreen from "../screens/StromerGuidelinesScreen";
import UserProfileScreen from  "../screens/UserProfileScreen";
import SavedPostsScreen from "../screens/SavedPostsScreen";
import NewsDetailScreen from "../screens/NewsDetailScreen";
import ReelsScreen from "../screens/ReelsScreen";
import AsyncStorageForContacts from "@react-native-async-storage/async-storage";
import { CONTACTS_KEY as EMERGENCY_CONTACTS_KEY } from "../utils/securityConfig";
import { syncEmergencyContacts } from "../utils/reels";
import CreateReelScreen from "../screens/CreateReelScreen";
import ReelProfileScreen from "../screens/ReelProfileScreen";
import MomentViewerScreen from "../screens/MomentViewerScreen";
import CreateTextMomentScreen from "../screens/CreateTextMomentScreen";
import CreateMomentScreen from "../screens/CreateMomentScreen";

// --- NEW PROFILE SUB-SCREENS ---
import MyActivityScreen from "../screens/MyActivityScreen";
import MySubscriptionsScreen from "../screens/MySubscriptionsScreen";
import SettingsScreen from "../screens/SettingsScreen";
import PrivacySecurityScreen from "../screens/PrivacySecurityScreen";
import HelpSupportScreen from "../screens/HelpSupportScreen";

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

// Tab item: icon with its name underneath. The active tab's icon is filled with the green gradient.
const TabIcon = ({ focused, Icon, shape, label, badgeCount }: { focused: boolean; Icon: any; shape: TabShape; label: string; badgeCount?: number }) => {
  const dark = useTheme().isDarkMode;
  const idle = dark ? "#D5DBD8" : "#0B0F0D";
  const formattedBadge = badgeCount && badgeCount > 99 ? "99+" : `${badgeCount}`;
  return (
    <YStack alignItems="center" justifyContent="center" width={66} height="100%" paddingTop={2}>
      <YStack width={44} height={36} justifyContent="center" alignItems="center">
        {focused ? <TabFillIcon shape={shape} size={29} /> : <Icon size={27} color={idle} weight="regular" />}
        {badgeCount !== undefined && badgeCount > 0 && (
          <YStack
            position="absolute" top={-3} right={0} minWidth={17} height={17} borderRadius={9}
            backgroundColor="#EF4444" justifyContent="center" alignItems="center" paddingHorizontal={3}
            borderWidth={2} borderColor={dark ? "#1E2220" : "#FFFFFF"}
          >
            <TText color="#FFFFFF" fontSize={8.5} fontFamily={F.b}>{formattedBadge}</TText>
          </YStack>
        )}
      </YStack>
      <TText marginTop={4} fontSize={10.5} fontFamily={focused ? F.b : F.m} color={focused ? GREEN : idle}
        numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</TText>
    </YStack>
  );
};

// Push notifications already opened in this app session (so a cold-start tap isn't replayed)
const handledPushIds = new Set<string>();

const MainTabs = () => {
  const { isDarkMode } = useTheme();
  useFreshFonts();
  const { devices } = useAllGridDevices();
  const navigation = useNavigation<any>();

  // Real unread count: alerts addressed to me, Stromers activity and recent electricity events; cleared when the tab is opened
  const unreadCount = useUnreadNotificationCount(devices);
  const unreadChats = useChatUnreadTotal();

  // Make sure Supabase's own login is present (restores it from the saved login if it went missing),
  // then register for push notifications
  useEffect(() => {
    ensureSupabaseSession().then((session) => {
      if (session) {
        registerForPushNotificationsAsync(session.user.id);
        // "online" / "last seen" in chats
        startPresence(session.user.id);
        // Emergency contacts' numbers → server, so reels I repost reach them (Stromreels)
        AsyncStorageForContacts.getItem(EMERGENCY_CONTACTS_KEY)
          .then((s) => { const l = s ? JSON.parse(s) : []; if (Array.isArray(l) && l.length) syncEmergencyContacts(l.map((c: any) => c?.phone || "")); })
          .catch(() => {});
        // Push alerts for power outages / restorations at my pinned home
        syncHomePowerSubscription();
        // A profile photo picked before photos were shared → share it now (once)
        publishSavedProfilePhotoIfNeeded();
        return;
      }
      Alert.alert(
        "Please sign in again",
        "Your login has expired, so SOS and journey alerts can't be sent or received. Sign out and sign back in to fix this.",
        [
          { text: "Later", style: "cancel" },
          { text: "Sign out", style: "destructive", onPress: () => { AuthService.logout().catch(() => {}); } },
        ]
      );
    });
  }, []);

  // Android notification channels + open the right screen when a push notification is tapped
  useEffect(() => {
    if (Platform.OS === "android") {
      Notifications.setNotificationChannelAsync("sos", {
        name: "SOS & safety alerts",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        vibrationPattern: [0, 500, 250, 500],
      }).catch(() => {});
      Notifications.setNotificationChannelAsync("default", {
        name: "General",
        importance: Notifications.AndroidImportance.HIGH,
        sound: "default",
      }).catch(() => {});
    }

    const openFromPush = (data: any, body?: string | null) => {
      if (!data) return;
      const id = data.alertId || data.messageId || `${data.type}-${data.createdAt}`;
      if (handledPushIds.has(id)) return;
      handledPushIds.add(id);
      const type = String(data.type || "");
      // Chat message → open that conversation
      if (type === "chat" && data.conversationId) {
        navigation.navigate("ChatScreen", { conversationId: data.conversationId });
        return;
      }
      // Power went off / came back at my home → that area's status page
      if ((type === "power_outage" || type === "power_restored") && data.deviceId) {
        navigation.navigate("CommunityZonesScreen", { areaId: data.deviceId, areaName: data.areaName || data.deviceId });
        return;
      }
      // Someone liked / commented on / reposted / saved my Stromreel → open it
      if (type.startsWith("activity_") && data.reelId) {
        navigation.navigate("ReelsScreen", { tab: "reels", reelId: data.reelId });
        return;
      }
      if (type.startsWith("activity_") && data.postId) {
        navigation.navigate("PostDetailScreen", { postId: data.postId });
        return;
      }
      if (type.startsWith("activity_") && data.newsId) {
        navigation.navigate("NewsDetailScreen", { newsId: data.newsId, toComments: true });
        return;
      }
      // New post in a community I joined, comment, reply or ⚠️ alert → open the post
      if (type.startsWith("post_") && data.postId) {
        navigation.navigate("PostDetailScreen", { postId: data.postId });
        return;
      }
      // (An older emergency push opens as a normal story below — no red banner any more)
      // A reply to my comment on a Strompulse News story → open the story
      if (type.startsWith("news_") && data.newsId) {
        navigation.navigate("NewsDetailScreen", { newsId: data.newsId, toComments: type === "news_comment" });
        return;
      }
      // "Taiwo added you to Family" → open the safety groups
      if (data.kind === "community_added") {
        navigation.navigate("CommunitiesScreen");
        return;
      }
      // Anything else about a Stromers community → its page, or the Stromers tab
      if (type.startsWith("community") || type.startsWith("post_") || type.startsWith("stromer")) {
        if (data.communityId) navigation.navigate("CommunityDetailScreen", { communityId: data.communityId, name: data.communityName });
        else navigation.navigate("MainTabs", { screen: "Information" }, { pop: true });
        return;
      }
      const mode =
        type === "emergency" ? (data.kind === "delay" ? "journey" : "sos")
        : type.startsWith("journey") ? "journey"
        : type.includes("location") ? "location"
        : null;
      if (!mode || !data.senderId) {
        navigation.navigate("MainTabs", { screen: "Notifications" }, { pop: true });
        return;
      }
      markContactBannerSeen(data.alertId);
      navigation.navigate("LiveTrackingScreen", {
        mode,
        senderId: data.senderId,
        senderName: data.senderName || "Contact",
        initialLat: typeof data.lat === "number" ? data.lat : undefined,
        initialLng: typeof data.lng === "number" ? data.lng : undefined,
        alertTime: data.createdAt || undefined,
        groupName: data.groupName || undefined,
      });
    };

    Notifications.getLastNotificationResponseAsync()
      .then((res) => { if (res) openFromPush(res.notification.request.content.data, res.notification.request.content.body); })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      recordCommunityPush(res.notification);
      openFromPush(res.notification.request.content.data, res.notification.request.content.body);
    });
    // Every Stromers push (new post in my community, comment on my post, reply, like…) is also
    // kept in the Notifications tab, even if it was never tapped
    const received = Notifications.addNotificationReceivedListener((n) => {
      recordCommunityPush(n);
    });
    Notifications.getPresentedNotificationsAsync()
      .then((list) => list.forEach((n) => recordCommunityPush(n)))
      .catch(() => {});
    return () => { sub.remove(); received.remove(); };
  }, []);

  return (
    <Tab.Navigator
      initialRouteName="Electricity"
      // Switching tabs always brings the bar back
      screenListeners={({ route }) => ({ focus: () => onTabFocus(route.name) })}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false, 
        // Floating rounded bar. On Information, Notifications and Chats it
        // slides away while scrolling down and comes back when scrolling up.
        tabBarStyle: {
          position: "absolute",
          bottom: Platform.OS === "ios" ? 30 : 18,
          start: 16,
          end: 16,
          // A very light grey tint so the bar stands out, while staying see-through
          backgroundColor: isDarkMode ? "rgba(44,50,47,0.80)" : "rgba(236,238,237,0.84)",
          borderRadius: 36,
          height: 80,
          borderTopWidth: 0,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: isDarkMode ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.09)",
          elevation: 0,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: isDarkMode ? 0.18 : 0.08,
          shadowRadius: 18,
          paddingHorizontal: 4,
          paddingBottom: 0,
          paddingTop: 0,
          transform: [{ translateY: tabBarHidden.interpolate({ inputRange: [0, 1], outputRange: [0, 150] }) }],
          opacity: tabBarHidden.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 0.4, 0] }),
        } as any,
        tabBarIconStyle: { width: 66, height: 64 },
        tabBarItemStyle: {
          justifyContent: "center",
          alignItems: "center", 
          height: "100%",
        },
      }}
    >
      {/* Order: Electricity · Security · Information · Notifications · Chats */}
      <Tab.Screen
        name="Electricity"
        component={ElectricityScreen}
        options={{ tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={Lightning} shape="lightning" label="Electricity" /> }}
      />
      <Tab.Screen
        name="Safety"
        component={SafetyScreen}
        options={{ tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={ShieldCheck} shape="shield" label="Security" /> }}
      />
      <Tab.Screen
        name="Information"
        component={CommunityHubScreen}
        options={{ tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={Newspaper} shape="news" label="Information" /> }}
      />
      <Tab.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={Bell} shape="bell" label="Notifications" badgeCount={unreadCount} /> }}
      />
      <Tab.Screen
        name="Messages"
        component={ChatListScreen}
        options={{ tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={ChatCircleDots} shape="chat" label="Chats" badgeCount={unreadChats} /> }}
      />
    </Tab.Navigator>
  );
};

/** Covers the app until an account without a phone number adds one (older and Google accounts). */
const RequirePhone = () => {
  const [needed, setNeeded] = React.useState(false);
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    accountNeedsPhone().then((n) => {
      if (!alive) return;
      // An iPhone pop-up keeps the clock colour from behind it until the colour changes while it is open,
      // so start dark and turn it white once it has opened (the top of this screen is dark green)
      if (n && Platform.OS === "ios") StatusBar.setBarStyle("dark-content");
      setNeeded(n);
    });
    return () => { alive = false; };
  }, []);
  return (
    <Modal visible={needed} animationType="slide" onShow={() => setShown(true)} onRequestClose={() => {}}>
      <LinkPhoneScreen required onDone={() => setNeeded(false)} />
      {/* Comes after the screen so it wins over the white clock that screen asks for too early */}
      <StatusBar barStyle={shown || Platform.OS !== "ios" ? "light-content" : "dark-content"} />
    </Modal>
  );
};

const RootNavigator = ({ isSignedIn }: { isSignedIn: boolean }) => {
  if (!isSignedIn) {
    return <AuthNavigator />;
  }

  return (
    <>
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={MainTabs} />
      {/* Profile opens from the side menu now that Messages took its tab */}
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="JourneyShareScreen" component={JourneyShareScreen} />
      <Stack.Screen name="ContactsScreen" component={ContactsScreen} />
      <Stack.Screen name="SafetySettingsScreen" component={SafetySettingsScreen} />
      <Stack.Screen name="SafetyToolsScreen" component={SafetyToolsScreen} />
      <Stack.Screen name="SafetyTipsScreen" component={SafetyTipsScreen} />
      <Stack.Screen name="CommunitiesScreen" component={CommunitiesScreen} />
      <Stack.Screen name="SafetyAnalyticsScreen" component={SafetyAnalyticsScreen} />
      <Stack.Screen name="ChatListScreen" component={ChatListScreen} />
      <Stack.Screen name="ChatScreen" component={ChatScreen} />
      <Stack.Screen name="NewChatScreen" component={NewChatScreen} />
      <Stack.Screen name="CommunitySearchScreen" component={CommunitySearchScreen} />
      <Stack.Screen name="CommunityDetailScreen" component={CommunityDetailScreen} />
      <Stack.Screen name="CreatePostScreen" component={CreatePostScreen} options={{ presentation: "modal", gestureEnabled: false }} />
      <Stack.Screen name="PostDetailScreen" component={PostDetailScreen} />
      <Stack.Screen name="StromerGuidelinesScreen" component={StromerGuidelinesScreen} />
      <Stack.Screen name="UserProfileScreen" component={UserProfileScreen} />
      <Stack.Screen name="SavedPostsScreen" component={SavedPostsScreen} />
      <Stack.Screen name="NewsDetailScreen" component={NewsDetailScreen} />
      <Stack.Screen name="ReelsScreen" component={ReelsScreen} />
      <Stack.Screen name="CreateReelScreen" component={CreateReelScreen} options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
      <Stack.Screen name="ReelProfileScreen" component={ReelProfileScreen} />
      <Stack.Screen name="MomentViewerScreen" component={MomentViewerScreen} options={{ animation: "fade", gestureEnabled: false }} />
      <Stack.Screen name="CreateTextMomentScreen" component={CreateTextMomentScreen} options={{ animation: "fade" }} />
      <Stack.Screen name="CreateMomentScreen" component={CreateMomentScreen} options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
      <Stack.Screen name="EditProfileScreen" component={EditProfileScreen} />
      <Stack.Screen name="AboutScreen" component={AboutScreen} />
      <Stack.Screen name="RequestDeviceScreen" component={RequestDeviceScreen} />
      <Stack.Screen name="SensorRequestScreen" component={SensorRequestScreen} />
      <Stack.Screen name="StrompulseFeaturesScreen" component={StrompulseFeaturesScreen} />
      <Stack.Screen name="LinkPhone" component={LinkPhoneScreen} options={{ headerShown: false }} />
      <Stack.Screen name="LinkEmail" component={LinkEmailScreen} />
      <Stack.Screen name="PlaceDetailScreen" component={PlaceDetailScreen} />
      <Stack.Screen name="CommunityZonesScreen" component={CommunityZonesScreen} />
      <Stack.Screen name="LiveTrackingScreen" component={LiveTrackingScreen} />
      <Stack.Screen name="EmergencyMapScreen" component={EmergencyMapScreen} />
      <Stack.Screen name="EmergencyDirectionScreen" component={EmergencyDirectionScreen} />
      {/* Alias so any older "EmergencyDirectionsScreen" link still works */}
      <Stack.Screen name="EmergencyDirectionsScreen" component={EmergencyDirectionScreen} />
      
      {/* --- NEW PROFILE SUB-SCREENS --- */}
      <Stack.Screen name="MyActivityScreen" component={MyActivityScreen} />
      <Stack.Screen name="MySubscriptionsScreen" component={MySubscriptionsScreen} />
      <Stack.Screen name="SettingsScreen" component={SettingsScreen} />
      <Stack.Screen name="PrivacySecurityScreen" component={PrivacySecurityScreen} />
      <Stack.Screen name="HelpSupportScreen" component={HelpSupportScreen} />
    </Stack.Navigator>
    <RequirePhone />
    </>
  );
};

export default RootNavigator;