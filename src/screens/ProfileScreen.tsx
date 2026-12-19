import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
  Switch,
  Image,
  Alert,
  SafeAreaView
} from "react-native";
import { MaterialCommunityIcons, Feather } from "@expo/vector-icons";
import * as Location from "expo-location";
import AuthService from "../services/authService";
import supabase from "../config/supabase";
import { useTheme } from "../theme/ThemeContext";
import ThemeModeSelector from "../components/ThemeModeSelector";
import { User } from "../types";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { loadSecuritySettings } from "../utils/securityConfig";
import { SkeletonGroup, SkeletonList, Sk } from "../components/Skeleton";
import { BackButton } from "../components/BackButton";

const ProfileScreen = ({ navigation, route }: any) => {
  const { theme, isDarkMode } = useTheme();
  const styles = getStyles(theme, isDarkMode);

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentLocation, setCurrentLocation] = useState<string>("Locating...");
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string>("Stromer");
  const [contactCount, setContactCount] = useState<number>(0);
  const [deviceCount, setDeviceCount] = useState<number>(0);
  const [favoriteName, setFavoriteName] = useState<string>("");
  const [email, setEmail] = useState<string>("");

  // Real-time updates from Settings Screen
  useEffect(() => {
    if (route.params?.updatedName) {
      setFullName(route.params.updatedName);
      setUser((prev: any) => ({ ...prev, full_name: route.params.updatedName }));
    }
    if (route.params?.updatedImage !== undefined) {
      setAvatarUri(route.params.updatedImage);
    }
  }, [route.params?.updatedName, route.params?.updatedImage]);

  useEffect(() => {
    const initializeProfile = async () => {
      try {
        const session = await AuthService.getCurrentSession();
        if (session) {
          setUser(session.user);
          setFullName(session.user.full_name || (session.user as any).user_metadata?.full_name || "Stromer");
          if (!avatarUri && session.user.avatar_url) {
            setAvatarUri(session.user.avatar_url);
          }
        }

        // Check local storage for real-time overrides
        const localName = await AsyncStorage.getItem("global_name");
        const localAvatar = await AsyncStorage.getItem("global_avatar");
        if (localName) setFullName(localName);
        if (localAvatar) setAvatarUri(localAvatar);

        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          setCurrentLocation("Ibadan, Oyo State");
          return;
        }

        let location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        let response = await Location.reverseGeocodeAsync({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        });

        if (response && response.length > 0) {
          const address = response[0];
          const locality = address.district || address.subregion || address.city || "Ibadan";
          const region = address.region || "Oyo State";
          setCurrentLocation(`${locality}, ${region}`);
        } else {
          setCurrentLocation("Ibadan, Oyo State");
        }
      } catch (err) {
        console.error("Error initializing profile data:", err);
        setCurrentLocation("Ibadan, Oyo State");
      } finally {
        setLoading(false);
      }
    };

    initializeProfile();
  }, []);

  // Refresh name/avatar + safety/device summaries every time the tab is opened
  // (e.g. after Edit Profile, adding emergency contacts or linking a device)
  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const [localName, localAvatar, contactsRaw, devicesRaw, settings] = await Promise.all([
            AsyncStorage.getItem("global_name"),
            AsyncStorage.getItem("global_avatar"),
            AsyncStorage.getItem("strompulse_emergency_contacts"),
            AsyncStorage.getItem("strompulse_linked_devices"),
            loadSecuritySettings(),
          ]);
          if (localName) setFullName(localName);
          if (localAvatar) setAvatarUri(localAvatar);
          setEmail((await supabase.auth.getSession()).data.session?.user?.email || "");
          const contacts = contactsRaw ? JSON.parse(contactsRaw) : [];
          setContactCount(Array.isArray(contacts) ? contacts.length : 0);
          const devices = devicesRaw ? JSON.parse(devicesRaw) : [];
          setDeviceCount(Array.isArray(devices) ? devices.length : 0);
          setFavoriteName((settings as any)?.localSecurityName || "");
        } catch (e) {}
      })();
    }, [])
  );

  const handleLogoutPress = () => {
    Alert.alert(
      "Log Out",
      "Are you sure you want to log out of your account?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log Out",
          style: "destructive",
          onPress: async () => {
            try {
              await AuthService.logout();
            } catch (err) {
              console.error("Error logging out:", err);
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  // Delete account: two confirmations, then the account and its data are removed for good
  const [deleting, setDeleting] = useState(false);
  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete your account?",
      "Your profile, posts, chats, emergency contacts and settings will be permanently deleted. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          style: "destructive",
          onPress: () =>
            Alert.alert("Are you absolutely sure?", "Tap Delete forever to permanently delete your Strompulse account.", [
              { text: "Keep my account", style: "cancel" },
              {
                text: "Delete forever",
                style: "destructive",
                onPress: async () => {
                  setDeleting(true);
                  try {
                    const { error } = await supabase.rpc("delete_my_account");
                    if (error) throw error;
                    await AsyncStorage.clear().catch(() => {});
                    await AuthService.logout().catch(() => {});
                  } catch (e: any) {
                    Alert.alert("Couldn't delete account", "Please check your connection and try again, or contact Help & Support.");
                  } finally {
                    setDeleting(false);
                  }
                },
              },
            ]),
        },
      ],
      { cancelable: true }
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: 70, backgroundColor: theme.background }]}>
        <SkeletonGroup style={{ alignItems: "center", gap: 12, marginBottom: 24 }}><Sk w={92} h={92} r={46} /><Sk w={160} h={18} /><Sk w={110} /></SkeletonGroup>
        <SkeletonList count={7} padding={24} avatar={40} />
      </View>
    );
  }

  const MenuCard = ({ icon, title, subtitle, rightElement, onPress, isLast = false, isDestructive = false }: any) => (
    <TouchableOpacity
      style={[styles.menuItem, !isLast && styles.menuItemBorder]}
      onPress={onPress}
      disabled={!onPress && !rightElement}
      activeOpacity={0.7}
    >
      <View style={styles.menuItemLeft}>
        <MaterialCommunityIcons name={icon} size={22} color={isDestructive ? "#EF4444" : theme.textPrimary} style={{ marginRight: 16 }} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.menuTitle, isDestructive && { color: "#EF4444" }]}>{title}</Text>
          {subtitle ? <Text style={styles.menuSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
      </View>
      {rightElement ? (
        rightElement
      ) : (
        <Feather name="chevron-right" size={20} color={theme.textSecondary} />
      )}
    </TouchableOpacity>
  );

  const MenuGroup = ({ children }: any) => (
    <View style={styles.menuGroup}>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />

      {/* Clean Header */}
      <View style={styles.header}>
        {/* Profile now opens from the side menu (the Messages tab replaced it) */}
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>Profile</Text>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate("MainTabs", { screen: "Notifications" }, { pop: true })}>
          <MaterialCommunityIcons name="bell" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator contentContainerStyle={styles.scrollContent}>

        {/* Centered Avatar Section (No Edit Button) */}
        <View style={styles.profileSection}>
          <View style={styles.avatarContainer}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarText}>
                  {fullName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.cameraBadge}>
              <MaterialCommunityIcons name="check-decagram" size={14} color="#FFF" />
            </View>
          </View>

          <Text style={styles.userName}>{fullName}</Text>
          <Text style={styles.userLocation}>{currentLocation}</Text>
        </View>

        {/* Safety */}
        <Text style={styles.groupLabel}>SAFETY</Text>
        <MenuGroup>
          <MenuCard
            icon="account-group"
            title="Emergency Contacts"
            subtitle={contactCount > 0 ? `${contactCount} contact${contactCount === 1 ? "" : "s"}${favoriteName ? ` · Local security: ${favoriteName}` : ""}` : "Add people to alert in an emergency"}
            onPress={() => navigation.navigate("ContactsScreen")}
          />
          <MenuCard icon="shield-lock" title="Security Preferences" subtitle="SOS delivery, emergency numbers, auto-sharing" isLast={true} onPress={() => navigation.navigate("SafetySettingsScreen")} />
        </MenuGroup>

        {/* Menu Groups */}
        <Text style={styles.groupLabel}>ACCOUNT</Text>
        <MenuGroup>
          {/* Email is optional: it's where log-in and password-reset codes go */}
          <MenuCard
            icon="email"
            title="Email"
            subtitle={email || "Add one to get log-in and password codes"}
            onPress={email ? undefined : () => navigation.navigate("LinkEmail")}
            rightElement={email ? <Feather name="check-circle" size={18} color="#10BE7E" /> : undefined}
          />
          <MenuCard icon="clock-time-four" title="My Activity" onPress={() => navigation.navigate("MyActivityScreen")} />
          <MenuCard icon="bookmark" title="My Subscriptions" isLast={true} onPress={() => navigation.navigate("MySubscriptionsScreen")} />
        </MenuGroup>

        <Text style={styles.groupLabel}>SETTINGS</Text>
        <MenuGroup>
          <MenuCard icon="cog" title="Edit Profile" onPress={() => navigation.navigate("SettingsScreen", { currentName: fullName, currentImage: avatarUri })} />
          <MenuCard icon="shield-check" title="Privacy & Security" isLast={true} onPress={() => navigation.navigate("PrivacySecurityScreen")} />
        </MenuGroup>

        <Text style={styles.groupLabel}>APPEARANCE</Text>
        <MenuGroup>
          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 }}>
            <View style={styles.menuItemLeft}>
              <MaterialCommunityIcons name="palette" size={22} color={theme.textPrimary} style={{ marginRight: 16 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Theme</Text>
                <Text style={styles.menuSubtitle}>Light, Dark or Stromer green</Text>
              </View>
            </View>
            <ThemeModeSelector showLabel={false} />
          </View>
        </MenuGroup>

        <Text style={styles.groupLabel}>SUPPORT</Text>
        <MenuGroup>
          <MenuCard icon="information" title="About Strompulse" onPress={() => navigation.navigate("AboutScreen")} />
          <MenuCard icon="help-circle" title="Help & Support" isLast={true} onPress={() => navigation.navigate("HelpSupportScreen")} />
        </MenuGroup>

        <MenuGroup>
          <MenuCard
            icon="logout-variant"
            title="Log out"
            isLast={true}
            isDestructive={true}
            onPress={handleLogoutPress}
          />
        </MenuGroup>

        <MenuGroup>
          <MenuCard
            icon="account-remove"
            title={deleting ? "Deleting account…" : "Delete account"}
            subtitle="Permanently delete your account and data"
            isLast={true}
            isDestructive={true}
            onPress={deleting ? undefined : handleDeleteAccount}
          />
        </MenuGroup>


      </ScrollView>
    </SafeAreaView>
  );
};

const getStyles = (theme: any, isDarkMode: boolean) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: isDarkMode ? "#0E110F" : theme.pageBg },
  container: { flex: 1, backgroundColor: isDarkMode ? "#0E110F" : theme.pageBg },
  center: { justifyContent: "center", alignItems: "center" },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 20 : 10,
    paddingBottom: 10,
  },
  iconBtn: { width: 40, height: 40, justifyContent: "center", alignItems: "center" },
  headerTitle: { fontSize: 16, fontFamily: "SoraTitle-Bold", color: theme.textPrimary },

  scrollContent: { paddingBottom: 40 },

  profileSection: { alignItems: "center", marginBottom: 32, marginTop: 10 },
  avatarContainer: { position: "relative", marginBottom: 16 },
  avatarImage: { width: 100, height: 100, borderRadius: 50, borderWidth: 3, borderColor: "#10BE7E" },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "#064E3B",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#10BE7E",
  },
  avatarText: { fontSize: 40, fontFamily: "Chirp-Heavy", color: "#FFFFFF" },
  cameraBadge: {
    position: "absolute",
    bottom: 2,
    right: 2,
    backgroundColor: "#10BE7E",
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: isDarkMode ? "#0E110F" : theme.pageBg,
  },
  userName: { fontSize: 20, fontFamily: "Chirp-Bold", color: theme.textPrimary, marginBottom: 4 },
  userLocation: { fontSize: 13, fontFamily: "Chirp-Medium", color: theme.textSecondary, marginBottom: 0 },

  menuGroup: {
    backgroundColor: isDarkMode ? "#171C19" : "#FFFFFF",
    marginHorizontal: 20,
    borderRadius: 24,
    marginBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
  },
  menuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 18,
    paddingHorizontal: 20,
  },
  menuItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: isDarkMode ? "#1F2E27" : theme.soft,
  },
  menuItemLeft: { flexDirection: "row", alignItems: "center", flex: 1, paddingRight: 10 },
  menuTitle: { fontSize: 14, fontFamily: "Chirp-Bold", color: theme.textPrimary },

  menuSubtitle: { fontSize: 11, fontFamily: "Chirp-Medium", color: theme.textSecondary, marginTop: 2 },
  groupLabel: { fontSize: 11, fontFamily: "Chirp-Bold", color: theme.textSecondary, letterSpacing: 1.5, marginHorizontal: 24, marginBottom: 10 },

  versionText: {
    textAlign: "center",
    fontSize: 12,
    fontFamily: "Chirp-Medium",
    color: theme.textSecondary,
    marginTop: 10,
  },
});

export default ProfileScreen;