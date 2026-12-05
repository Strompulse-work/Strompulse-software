import React, { useState, useCallback } from "react";
import {
  Platform, StatusBar, ScrollView, Switch, TouchableOpacity, SafeAreaView, TextInput, Alert
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import AuthService from "../services/authService";
import { useFocusEffect } from "@react-navigation/native";
import {
  CONTACTS_KEY, DEFAULT_EMERGENCY_NUMBER, DEFAULT_SECURITY_SETTINGS, SecuritySettings, AutoShareFrequency,
  SmsQuota, SMS_SOS_MONTHLY_LIMIT, AUTO_SHARE_HOURS, formatHour,
  loadSecuritySettings, saveSecuritySettings, getSmsSosQuota, isValidPhone,
} from "../utils/securityConfig";

const SafetySettingsScreen = ({ navigation }: any) => {
  const { theme, isDarkMode } = useTheme();
  const cardBg = isDarkMode ? "#171C19" : "#FFFFFF";
  const cardBorder = isDarkMode ? "#252C28" : theme.soft;
  const inputBg = isDarkMode ? "#1F2622" : theme.softAlt;
  const inputBorder = isDarkMode ? "#252C28" : theme.divider;

  const [settings, setSettings] = useState<SecuritySettings>(DEFAULT_SECURITY_SETTINGS);
  const [userName, setUserName] = useState("Stromer");
  const [emergencyContacts, setEmergencyContacts] = useState<any[]>([]);
  const [smsQuota, setSmsQuota] = useState<SmsQuota>({ used: 0, remaining: SMS_SOS_MONTHLY_LIMIT, limit: SMS_SOS_MONTHLY_LIMIT });

  // local text fields (saved on blur)
  const [customMessage, setCustomMessage] = useState("");
  const [fakeCallName, setFakeCallName] = useState("Mum");
  const [policeNumber, setPoliceNumber] = useState(DEFAULT_EMERGENCY_NUMBER);
  const [ambulanceNumber, setAmbulanceNumber] = useState(DEFAULT_EMERGENCY_NUMBER);
  const [secName, setSecName] = useState("");
  const [secPhone, setSecPhone] = useState("");

  useFocusEffect(
    useCallback(() => {
      const load = async () => {
        const session = await AuthService.getCurrentSession();
        if (session?.user) setUserName((session.user as any).full_name?.split(" ")[0] || "Stromer");
        else {
          const localName = await AsyncStorage.getItem("global_name");
          if (localName) setUserName(localName.split(" ")[0]);
        }
        const s = await loadSecuritySettings();
        setSettings(s);
        setCustomMessage(s.customMessage);
        setFakeCallName(s.fakeCallName);
        setPoliceNumber(s.policeNumber);
        setAmbulanceNumber(s.ambulanceNumber);
        setSecName(s.localSecurityName);
        setSecPhone(s.localSecurityPhone);

        const saved = await AsyncStorage.getItem(CONTACTS_KEY);
        setEmergencyContacts(saved ? JSON.parse(saved).filter((c: any) => c.isEmergency) : []);
        setSmsQuota(await getSmsSosQuota());
      };
      load();
    }, [])
  );

  const update = async (patch: Partial<SecuritySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    await saveSecuritySettings(patch);
  };

  const saveNumber = (key: "policeNumber" | "ambulanceNumber", value: string, setter: (v: string) => void) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setter(DEFAULT_EMERGENCY_NUMBER);
      update({ [key]: DEFAULT_EMERGENCY_NUMBER } as any);
      return;
    }
    if (!isValidPhone(trimmed)) {
      Alert.alert("Invalid number", "Please enter a valid phone number (3–15 digits).");
      setter(settings[key]);
      return;
    }
    update({ [key]: trimmed } as any);
  };

  const saveLocalSecurity = () => {
    const phone = secPhone.trim();
    if (phone && !isValidPhone(phone)) {
      Alert.alert("Invalid number", "Please enter a valid phone number for your local security contact.");
      return;
    }
    // Without a number there is nobody to add to SOS
    update({ localSecurityName: secName.trim(), localSecurityPhone: phone, ...(phone ? {} : { addLocalSecurityToSos: false }) });
  };

  const pickLocalSecurityFromContacts = (c: any) => {
    setSecName(c.name);
    setSecPhone(c.phone);
    update({ localSecurityName: c.name, localSecurityPhone: c.phone });
  };

  const toggleLocalSecurityInSos = (v: boolean) => {
    if (v && !secPhone.trim()) {
      Alert.alert("Add a number first", "Enter your local security contact's phone number, then turn this on.");
      return;
    }
    if (v && secPhone.trim() && !isValidPhone(secPhone.trim())) {
      Alert.alert("Invalid number", "Please fix the local security contact's phone number first.");
      return;
    }
    // Make sure the latest typed name/number are saved together with the toggle
    update({ addLocalSecurityToSos: v, localSecurityName: secName.trim(), localSecurityPhone: secPhone.trim() });
  };

  const SectionLabel = ({ children }: any) => (
    <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5} marginBottom={12} marginLeft={4}>{children}</TText>
  );

  const ToggleRow = ({ icon, iconColor, iconBg, title, subtitle, value, onChange, isLast }: any) => (
    <XStack padding={20} alignItems="center" borderBottomWidth={isLast ? 0 : 1} borderBottomColor={cardBorder}>
      <YStack width={40} height={40} borderRadius={20} backgroundColor={iconBg} justifyContent="center" alignItems="center" marginRight={16}>
        <Feather name={icon} size={18} color={iconColor} />
      </YStack>
      <YStack flex={1} paddingRight={10}>
        <TText fontFamily="Chirp-Bold" fontSize={15} color={theme.textPrimary} marginBottom={2}>{title}</TText>
        <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} lineHeight={17}>{subtitle}</TText>
      </YStack>
      <Switch trackColor={{ false: inputBorder, true: "#10BE7E" }} thumbColor="#FFFFFF" onValueChange={onChange} value={value} />
    </XStack>
  );

  const NumberInput = ({ label, value, onChangeText, onBlur, icon, iconColor }: any) => (
    <YStack marginBottom={12}>
      <TText fontFamily="Chirp-Bold" fontSize={12} color={theme.textPrimary} marginBottom={6}>{label}</TText>
      <XStack backgroundColor={inputBg} borderRadius={16} paddingHorizontal={16} height={52} alignItems="center" borderWidth={1} borderColor={inputBorder}>
        <Feather name={icon} size={16} color={iconColor} style={{ marginRight: 10 }} />
        <TextInput style={{ flex: 1, fontFamily: "Chirp-Medium", fontSize: 15, color: theme.textPrimary }} keyboardType="phone-pad" value={value} onChangeText={onChangeText} onBlur={onBlur} placeholder={DEFAULT_EMERGENCY_NUMBER} placeholderTextColor={theme.textSecondary} />
      </XStack>
    </YStack>
  );

  const shareOptions: { value: AutoShareFrequency; label: string }[] = [
    { value: 0, label: "Off" }, { value: 1, label: "Once" }, { value: 2, label: "Twice" }, { value: 3, label: "3 times" },
  ];

  return (
    <YStack flex={1} backgroundColor={isDarkMode ? "#0E110F" : theme.pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={24} paddingTop={Platform.OS === "android" ? 20 : 10} paddingBottom={24}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: inputBg, borderRadius: 12, borderWidth: 1, borderColor: inputBorder }}>
            <Feather name="chevron-left" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <YStack marginLeft={16}>
            <TText fontFamily="Chirp-Heavy" fontSize={18} color={theme.textPrimary}>Security Preferences</TText>
            <TText fontFamily="Chirp-Medium" fontSize={10} color={theme.textSecondary} marginTop={2} letterSpacing={1}>CONTACTS, ALERTS & PRIVACY</TText>
          </YStack>
        </XStack>

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40 }}>

          {/* 1. EMERGENCY CONTACTS (top) — same card as the old one on the Safety screen */}
          <SectionLabel>EMERGENCY CONTACTS</SectionLabel>
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate("ContactsScreen")}>
            <YStack backgroundColor={cardBg} borderRadius={24} paddingVertical={16} paddingHorizontal={18} borderWidth={1} borderColor="#10BE7E" marginBottom={12}>
              <XStack justifyContent="space-between" alignItems="flex-start" marginBottom={14}>
                <YStack flex={1}>
                  <XStack alignItems="center" marginBottom={4}>
                    <Feather name="users" size={16} color={theme.textPrimary} style={{ marginRight: 8 }} />
                    <TText fontFamily="Chirp-Heavy" fontSize={16} color={theme.textPrimary}>Emergency Contacts</TText>
                  </XStack>
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary}>{emergencyContacts.length} of 3 contacts will be alerted{settings.addLocalSecurityToSos && settings.localSecurityPhone ? " + local security" : ""}</TText>
                </YStack>
                <TText fontFamily="Chirp-Bold" fontSize={13} color="#10BE7E">Manage</TText>
              </XStack>
              <XStack gap={16} alignItems="center">
                {emergencyContacts.slice(0, 3).map((contact, i) => (
                  <YStack key={contact.id || i} alignItems="center">
                    <YStack width={48} height={48} borderRadius={24} backgroundColor={isDarkMode ? contact.bgDark : contact.bg} justifyContent="center" alignItems="center" marginBottom={6}>
                      <TText fontFamily="Chirp-Heavy" fontSize={18} color={contact.color}>{contact.initial}</TText>
                    </YStack>
                    <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary}>{contact.name.split(" ")[0]}</TText>
                  </YStack>
                ))}
                {emergencyContacts.length < 3 && (
                  <YStack alignItems="center">
                    <YStack width={48} height={48} borderRadius={24} backgroundColor={inputBg} justifyContent="center" alignItems="center" marginBottom={6} borderWidth={1} borderColor={inputBorder} borderStyle="dashed">
                      <Feather name="plus" size={18} color="#10BE7E" />
                    </YStack>
                    <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary}>Add</TText>
                  </YStack>
                )}
              </XStack>
              <XStack marginTop={14} paddingTop={10} borderTopWidth={1} borderColor={cardBorder} alignItems="flex-start" gap={8}>
                <Feather name="info" size={12} color={theme.textSecondary} style={{ marginTop: 2 }} />
                <TText flex={1} fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} lineHeight={16}>
                  Contacts on StromPulse get an in-app alert. Others get WhatsApp when you're online, or SMS when you're offline.
                </TText>
              </XStack>
            </YStack>
          </TouchableOpacity>

          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate("CommunitiesScreen")}>
            <XStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={cardBorder} paddingVertical={12} paddingHorizontal={16} alignItems="center" marginBottom={32}>
              <Feather name="users" size={16} color="#10BE7E" style={{ marginRight: 10 }} />
              <TText flex={1} fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary}>Also alert a whole community on SOS — turn it on inside the group.</TText>
              <Feather name="chevron-right" size={16} color={theme.textSecondary} />
            </XStack>
          </TouchableOpacity>

          {/* 2. ALERT DELIVERY */}
          <SectionLabel>ALERT DELIVERY METHODS</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} marginBottom={12}>
            <ToggleRow icon="bell" iconColor="#10BE7E" iconBg={isDarkMode ? "rgba(16,190,126,0.1)" : "#ECFDF5"} title="StromPulse In-App" subtitle="Instant alert to contacts who use StromPulse" value={settings.notifyInApp} onChange={(v: boolean) => update({ notifyInApp: v })} />
            <ToggleRow icon="message-circle" iconColor="#22C55E" iconBg={isDarkMode ? "rgba(34,197,94,0.1)" : "#F0FDF4"} title="WhatsApp (Online)" subtitle="Used when you have internet. Unlimited." value={settings.notifyWhatsApp} onChange={(v: boolean) => update({ notifyWhatsApp: v })} />
            <ToggleRow isLast icon="message-square" iconColor="#3B82F6" iconBg={isDarkMode ? "rgba(59,130,246,0.1)" : "#EFF6FF"} title="SMS (Offline)" subtitle={`Used with no internet. ${smsQuota.remaining} of ${smsQuota.limit} SMS SOS alerts left this month.`} value={settings.notifySms} onChange={(v: boolean) => update({ notifySms: v })} />
          </YStack>
          <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} lineHeight={16} marginLeft={4} marginBottom={32}>
            SMS needs mobile network signal but not data. The SMS allowance resets automatically on the 1st of every month.
          </TText>

          {/* 3. EMERGENCY NUMBERS */}
          <SectionLabel>EMERGENCY SERVICE NUMBERS</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} padding={20} marginBottom={32}>
            <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} lineHeight={20} marginBottom={16}>
              Used by Call Police and Call Ambulance in Safety Tools. Default is {DEFAULT_EMERGENCY_NUMBER}.
            </TText>
            <NumberInput label="Police" icon="shield" iconColor="#3B82F6" value={policeNumber} onChangeText={setPoliceNumber} onBlur={() => saveNumber("policeNumber", policeNumber, setPoliceNumber)} />
            <NumberInput label="Ambulance" icon="plus-circle" iconColor="#EF4444" value={ambulanceNumber} onChangeText={setAmbulanceNumber} onBlur={() => saveNumber("ambulanceNumber", ambulanceNumber, setAmbulanceNumber)} />
            <TouchableOpacity onPress={() => { setPoliceNumber(DEFAULT_EMERGENCY_NUMBER); setAmbulanceNumber(DEFAULT_EMERGENCY_NUMBER); update({ policeNumber: DEFAULT_EMERGENCY_NUMBER, ambulanceNumber: DEFAULT_EMERGENCY_NUMBER }); }}>
              <TText fontFamily="Chirp-Bold" fontSize={12} color="#10BE7E" marginTop={4}>Reset both to {DEFAULT_EMERGENCY_NUMBER}</TText>
            </TouchableOpacity>
          </YStack>

          {/* 4. LOCAL SECURITY CONTACT (replaces "favorite contact") */}
          <SectionLabel>LOCAL SECURITY CONTACT</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} padding={20} marginBottom={32}>
            <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} lineHeight={20} marginBottom={16}>
              Your estate security, vigilante, street guard or anyone close by who can respond fast. Call them in one tap from Safety Tools.
            </TText>
            <XStack backgroundColor={inputBg} borderRadius={16} paddingHorizontal={16} height={52} alignItems="center" borderWidth={1} borderColor={inputBorder} marginBottom={12}>
              <Feather name="shield" size={16} color={theme.textSecondary} style={{ marginRight: 10 }} />
              <TextInput style={{ flex: 1, fontFamily: "Chirp-Medium", fontSize: 15, color: theme.textPrimary }} placeholder="Name (e.g. Estate Security)" placeholderTextColor={theme.textSecondary} value={secName} onChangeText={setSecName} onBlur={saveLocalSecurity} />
            </XStack>
            <XStack backgroundColor={inputBg} borderRadius={16} paddingHorizontal={16} height={52} alignItems="center" borderWidth={1} borderColor={inputBorder}>
              <Feather name="phone" size={16} color={theme.textSecondary} style={{ marginRight: 10 }} />
              <TextInput style={{ flex: 1, fontFamily: "Chirp-Medium", fontSize: 15, color: theme.textPrimary }} placeholder="Phone number" keyboardType="phone-pad" placeholderTextColor={theme.textSecondary} value={secPhone} onChangeText={setSecPhone} onBlur={saveLocalSecurity} />
            </XStack>
            {emergencyContacts.length > 0 && (
              <YStack marginTop={16}>
                <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} marginBottom={8}>Or pick from your emergency contacts</TText>
                <XStack flexWrap="wrap" gap={8}>
                  {emergencyContacts.map((c) => {
                    const selected = secPhone === c.phone;
                    return (
                      <TouchableOpacity key={c.id || c.phone} onPress={() => pickLocalSecurityFromContacts(c)}>
                        <YStack paddingHorizontal={14} paddingVertical={8} borderRadius={16} borderWidth={1} borderColor={selected ? "#10BE7E" : inputBorder} backgroundColor={selected ? "rgba(16,190,126,0.1)" : "transparent"}>
                          <TText fontFamily="Chirp-Bold" fontSize={12} color={selected ? "#10BE7E" : theme.textSecondary}>{c.name.split(" ")[0]}</TText>
                        </YStack>
                      </TouchableOpacity>
                    );
                  })}
                </XStack>
              </YStack>
            )}

            {/* Add to SOS */}
            <XStack marginTop={18} paddingTop={16} borderTopWidth={1} borderTopColor={cardBorder} alignItems="center">
              <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(239,68,68,0.12)" : "#FEE2E2"} justifyContent="center" alignItems="center" marginRight={14}>
                <Feather name="alert-triangle" size={17} color="#EF4444" />
              </YStack>
              <YStack flex={1} paddingRight={10}>
                <TText fontFamily="Chirp-Bold" fontSize={14} color={theme.textPrimary} marginBottom={2}>Automatically add to SOS</TText>
                <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} lineHeight={17}>
                  {settings.addLocalSecurityToSos && settings.localSecurityPhone
                    ? `${settings.localSecurityName || "Your local security contact"} is alerted every time you send SOS.`
                    : "Also alert your local security contact every time you send SOS."}
                </TText>
              </YStack>
              <Switch trackColor={{ false: inputBorder, true: "#10BE7E" }} thumbColor="#FFFFFF" onValueChange={toggleLocalSecurityInSos} value={!!settings.addLocalSecurityToSos} />
            </XStack>
          </YStack>

          {/* 5. AUTOMATIC LOCATION SHARING */}
          <SectionLabel>AUTOMATIC LOCATION SHARING</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} padding={20} marginBottom={32}>
            <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} lineHeight={20} marginBottom={16}>
              Send your location to your emergency contacts automatically each day. This is separate from SOS and Share My Journey.
            </TText>
            <XStack justifyContent="space-between" gap={8}>
              {shareOptions.map((opt) => {
                const selected = settings.autoShareFrequency === opt.value;
                return (
                  <TouchableOpacity key={opt.value} style={{ flex: 1 }} onPress={() => update({ autoShareFrequency: opt.value })}>
                    <YStack backgroundColor={selected ? "rgba(16,190,126,0.1)" : "transparent"} borderWidth={1} borderColor={selected ? "#10BE7E" : inputBorder} paddingVertical={12} borderRadius={12} alignItems="center">
                      <TText fontFamily="Chirp-Bold" fontSize={12} color={selected ? "#10BE7E" : theme.textSecondary}>{opt.label}</TText>
                    </YStack>
                  </TouchableOpacity>
                );
              })}
            </XStack>
            {settings.autoShareFrequency > 0 && (
              <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} marginTop={12}>
                Shares at {AUTO_SHARE_HOURS[settings.autoShareFrequency].map(formatHour).join(", ")} when you open StromPulse with internet access.
              </TText>
            )}
          </YStack>

          {/* 6. EMERGENCY MESSAGE */}
          <SectionLabel>EMERGENCY MESSAGE</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} padding={20} marginBottom={32}>
            <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} lineHeight={20} marginBottom={16}>
              This is what your contacts receive when you send SOS. Leave blank to use the default message.
            </TText>
            <YStack backgroundColor={inputBg} borderRadius={16} borderWidth={1} borderColor={inputBorder} padding={16}>
              <XStack alignItems="flex-start">
                <TText fontSize={14} marginRight={6} marginTop={2}>🆘</TText>
                <TextInput
                  style={{ flex: 1, fontFamily: "Chirp-Medium", fontSize: 14, color: theme.textPrimary, lineHeight: 22, minHeight: 60 }}
                  multiline
                  placeholder={`SOS from ${userName}. This is an emergency alert — please check on me.`}
                  placeholderTextColor={theme.textSecondary}
                  value={customMessage}
                  onChangeText={setCustomMessage}
                  onBlur={() => update({ customMessage })}
                />
              </XStack>
              <XStack borderTopWidth={1} borderTopColor={inputBorder} marginTop={12} paddingTop={12} alignItems="center">
                <Feather name="lock" size={12} color={theme.textSecondary} style={{ marginRight: 8 }} />
                <TText flex={1} fontFamily="Chirp-Regular" fontSize={11} color={theme.textSecondary} lineHeight={16}>
                  Always included: your location link (if enabled) and "Download Strompulse to view more details: strompulse.com/live"
                </TText>
              </XStack>
            </YStack>
          </YStack>

          {/* 7. FAKE CALL */}
          <SectionLabel>FAKE CALL</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} padding={20} marginBottom={32}>
            <TText fontFamily="Chirp-Medium" fontSize={13} color={theme.textSecondary} lineHeight={20} marginBottom={16}>
              The caller name shown when you start a Fake Call from Safety Tools.
            </TText>
            <XStack backgroundColor={inputBg} borderRadius={16} paddingHorizontal={16} height={52} alignItems="center" borderWidth={1} borderColor={inputBorder}>
              <TextInput style={{ flex: 1, fontFamily: "Chirp-Medium", fontSize: 15, color: theme.textPrimary }} placeholder="e.g. Mum, Boss..." placeholderTextColor={theme.textSecondary} value={fakeCallName} onChangeText={setFakeCallName} onBlur={() => update({ fakeCallName: fakeCallName.trim() || "Mum" })} />
            </XStack>
          </YStack>

          {/* 8. PRIVACY */}
          <SectionLabel>PRIVACY</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} marginBottom={32}>
            <ToggleRow isLast icon="map-pin" iconColor="#10BE7E" iconBg={isDarkMode ? "rgba(16,190,126,0.1)" : "#ECFDF5"} title="Include Location in Alerts" subtitle="Adds your location link to SOS and journey alerts" value={settings.locationSharing} onChange={(v: boolean) => update({ locationSharing: v })} />
          </YStack>

          {/* 9. BACKGROUND TRIGGER (premium) */}
          <SectionLabel>ADVANCED</SectionLabel>
          <YStack backgroundColor={cardBg} borderRadius={24} borderWidth={1} borderColor={cardBorder} marginBottom={16}>
            <XStack padding={20} alignItems="center" opacity={0.7}>
              <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(245,158,11,0.1)" : "#FEF3C7"} justifyContent="center" alignItems="center" marginRight={16}>
                <Feather name="zap" size={18} color="#F59E0B" />
              </YStack>
              <YStack flex={1} paddingRight={10}>
                <TText fontFamily="Chirp-Bold" fontSize={15} color={theme.textPrimary} marginBottom={2}>Trigger Without App Open</TText>
                <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary}>Activate SOS from the background</TText>
              </YStack>
              <YStack backgroundColor="#F59E0B" paddingHorizontal={8} paddingVertical={4} borderRadius={8}>
                <TText fontFamily="Chirp-Bold" fontSize={9} color="#FFF" letterSpacing={0.5}>PREMIUM · SOON</TText>
              </YStack>
            </XStack>
          </YStack>
          <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} lineHeight={16} marginLeft={4}>
            Arrival check-in has moved to Share My Journey.
          </TText>
        </ScrollView>
      </SafeAreaView>
    </YStack>
  );
};

export default SafetySettingsScreen;