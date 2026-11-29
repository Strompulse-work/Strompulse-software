// src/screens/StromerGuidelinesScreen.tsx — STROMER community guidelines (accept once before posting)
// Params: { requireAccept?: boolean }
import React, { useEffect, useState } from "react";
import { StatusBar, SafeAreaView, Platform, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Image } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import { GUIDELINES, hasAcceptedGuidelines, acceptGuidelines, communityErrorMessage } from "../utils/communities";
import { useCColors, GREEN } from "../components/community/ui";

const StromerGuidelinesScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const [accepted, setAccepted] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { hasAcceptedGuidelines().then(setAccepted); }, []);

  const onAccept = async () => {
    setSaving(true);
    try {
      await acceptGuidelines();
      setAccepted(true);
      navigation.goBack();
    } catch (e) {
      Alert.alert("Couldn't save", communityErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider }}>
            <Feather name="chevron-left" size={20} color={c.text} />
          </TouchableOpacity>
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={16} color={c.text} marginLeft={12}>STROMER Guidelines</TText>
        </XStack>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}>
          <YStack alignItems="center" marginTop={6} marginBottom={20}>
            <YStack width={72} height={72} borderRadius={22} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center" marginBottom={12}>
              <Image source={require("../../assets/images/strompulselogo.png")} style={{ width: 42, height: 42 }} resizeMode="contain" />
            </YStack>
            <TText fontFamily="SoraTitle-Bold" fontSize={20} color={c.text} textAlign="center">Communities are for{"\n"}Electricity, Security & Safety</TText>
            <TText fontFamily="Chirp-Medium" fontSize={13} color={c.sub} textAlign="center" marginTop={8} lineHeight={19}>
              StromPulse communities exist to keep neighbourhoods informed and safe. Anything else doesn't belong here.
            </TText>
          </YStack>

          <YStack backgroundColor={c.cardBg} borderRadius={22} borderWidth={1} borderColor={c.divider} overflow="hidden">
            {GUIDELINES.map((g, i) => (
              <XStack key={g.title} padding={16} gap={14} borderTopWidth={i ? 1 : 0} borderColor={c.divider}>
                <YStack width={36} height={36} borderRadius={18} backgroundColor={i === 1 || i === 2 ? (c.isDarkMode ? "rgba(239,68,68,0.15)" : "#FEE2E2") : c.greenSoft} justifyContent="center" alignItems="center">
                  <Feather name={g.icon as any} size={16} color={i === 1 || i === 2 ? "#EF4444" : GREEN} />
                </YStack>
                <YStack flex={1}>
                  <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text} marginBottom={3}>{i + 1}. {g.title}</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={12.5} color={c.sub} lineHeight={18}>{g.body}</TText>
                </YStack>
              </XStack>
            ))}
          </YStack>

          <XStack marginTop={16} backgroundColor={c.isDarkMode ? "rgba(239,68,68,0.10)" : "#FEF2F2"} borderRadius={16} padding={14} gap={10}>
            <Feather name="alert-octagon" size={16} color="#EF4444" />
            <TText flex={1} fontFamily="Chirp-Medium" fontSize={12} color={c.isDarkMode ? "#FCA5A5" : "#991B1B"} lineHeight={17}>
              Breaking these rules can get your posts removed and your account suspended from communities. STROMPULSE has zero tolerance for abusive content.
            </TText>
          </XStack>

          {accepted === null ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 24 }} />
          ) : accepted ? (
            <XStack marginTop={20} justifyContent="center" alignItems="center" gap={6}>
              <Feather name="check-circle" size={15} color={GREEN} />
              <TText fontFamily="Chirp-Bold" fontSize={13} color={GREEN}>You've agreed to these guidelines</TText>
            </XStack>
          ) : (
            <TouchableOpacity onPress={onAccept} disabled={saving} style={{ marginTop: 22 }}>
              <GXStack backgroundColor={GREEN} borderRadius={16} paddingVertical={15} justifyContent="center" alignItems="center" gap={8}>
                {saving ? <ActivityIndicator color="#FFF" /> : <Feather name="check" size={16} color="#FFF" />}
                <TText fontFamily="Chirp-Bold" fontSize={15} color="#FFF">{route.params?.requireAccept ? "I agree — let me post" : "I agree to the guidelines"}</TText>
              </GXStack>
            </TouchableOpacity>
          )}
        </ScrollView>
      </SafeAreaView>
    </YStack>
  );
};

export default StromerGuidelinesScreen;
