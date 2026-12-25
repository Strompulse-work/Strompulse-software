// src/screens/StrompulseFeaturesScreen.tsx — "Strompulse features" (from the side menu):
// what Strompulse is and everything it can do, explained in detail.
import React, { useState } from "react";
import { View, ScrollView, TouchableOpacity, Image, LayoutAnimation, Platform, UIManager } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { XStack, YStack, Text as TText } from "tamagui";
import {
  ArrowLeft, Lightning, Cpu, ShieldCheck, Newspaper, ChatsCircle, Bell, LockKey, CaretDown, CheckCircle,
} from "phosphor-react-native";
import { F, useFreshFonts, useFresh } from "../theme/fresh";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);

type Section = { key: string; icon: any; title: string; tagline: string; points: string[] };

const SECTIONS: Section[] = [
  {
    key: "light", icon: Lightning, title: "Live electricity", tagline: "Is there light right now? Know before you go.",
    points: [
      "See whether power is ON or OFF in your area, updated live from Strompulse sensors.",
      "Search any area, estate or street and see its status straight away.",
      "Today's uptime, how long power has been on or off, and how stable supply has been.",
      "Power insights: hours of light per day and per week, and how it is trending.",
      "Instant alerts the moment power goes off and the moment it comes back.",
      "A live city map with a radar for every area Strompulse covers.",
      "No sensor in your area yet? Request one from the Electricity tab.",
    ],
  },
  {
    key: "sensor", icon: Cpu, title: "Strompulse sensor", tagline: "Your own sensor for your home, shop or family.",
    points: [
      "A small plug-in sensor. Plug it into any socket and connect in about a minute.",
      "Your own private power dashboard: know the exact moment power goes off or comes back.",
      "Track hours of power per day and week, and estimate what you spend.",
      "Check your other places, like your shop or your parents' house, without calling anyone.",
      "Request one from the Electricity tab with your name, address and email.",
    ],
  },
  {
    key: "safety", icon: ShieldCheck, title: "Safety", tagline: "Help is one tap away.",
    points: [
      "One-tap SOS sends your live location to your emergency contacts by notification and SMS.",
      "Share My Journey lets the people you trust follow your trip live until you arrive.",
      "Nearby Help shows the closest police stations, hospitals and pharmacies, with directions.",
      "Safety tools: quick-call your estate security or a trusted contact, share your location link, flashlight and fake incoming call.",
      "Safety groups for family or work, to share journeys and SOS with everyone at once.",
      "Pick emergency contacts from your phone and see who is already on Strompulse.",
    ],
  },
  {
    key: "info", icon: Newspaper, title: "News and Stromreels", tagline: "What's happening in Nigeria and in your city.",
    points: [
      "Strompulse News: automated updates on what is happening in Nigeria and your city.",
      "Don't like a story? Tap ⋯ and hide it, and it won't show in your feed again.",
      "Stromreels: short videos you can like, comment on, repost, save and share.",
      "Message a creator straight from their reel.",
      "Communities: join your city's community, post, and see trending stories.",
    ],
  },
  {
    key: "chats", icon: ChatsCircle, title: "Chats and Stromoments", tagline: "Stay close to the people around you.",
    points: [
      "One-to-one and group chats with photos, voice notes and online status.",
      "Stromoments: photo, video or text moments that last 24 hours.",
      "Text Stromoments: write a status and choose its background colour and font.",
      "Hide the Stromoments of anyone you'd rather not see.",
    ],
  },
  {
    key: "alerts", icon: Bell, title: "Notifications", tagline: "Everything important, in one place.",
    points: [
      "Power on and off alerts, SOS and journey updates.",
      "Likes, comments, reposts and saves on your posts and Stromreels, plus new messages.",
      "Old notifications clear by themselves after 2 weeks.",
    ],
  },
  {
    key: "trust", icon: LockKey, title: "Privacy and sign-in", tagline: "Your data stays yours.",
    points: [
      "Sign in with email, Google or Apple.",
      "Lock the app with Face ID or your fingerprint.",
      "Your location is only used for live electricity, safety and nearby help.",
      "Emergency contacts only get the alerts you send.",
      "Strompulse is free for everyone. The personal sensor is the only paid extra.",
    ],
  },
];

const StrompulseFeaturesScreen = ({ navigation }: any) => {
  useFreshFonts();
  const T = useFresh();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>("light");
  const toggle = (k: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => (o === k ? null : k));
  };

  return (
    <View style={{ flex: 1, backgroundColor: T.page }}>
      <XStack paddingTop={insets.top + 8} paddingHorizontal={16} paddingBottom={10} alignItems="center" gap={12}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel="Back">
          <YStack width={40} height={40} borderRadius={20} backgroundColor={T.card} alignItems="center" justifyContent="center" {...T.shadow}>
            <ArrowLeft size={20} color={T.ink} weight="bold" />
          </YStack>
        </TouchableOpacity>
        <TText fontFamily={F.b} fontSize={19} color={T.ink} letterSpacing={-0.4}>Strompulse features</TText>
      </XStack>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 30 }}>
        <YStack marginTop={6} backgroundColor={T.card} borderRadius={26} padding={20} alignItems="center" {...T.shadow}>
          <Image source={require("../../assets/images/strompulselogo.png")} style={{ width: 64, height: 64 }} resizeMode="contain" />
          <TText fontFamily={F.b} fontSize={22} color={T.ink} marginTop={10} letterSpacing={-0.5}>Strompulse</TText>
          <TText fontFamily={F.m} fontSize={13} color={T.accentText} marginTop={2}>Electricity, safety and news for your city</TText>
          <TText fontFamily={F.r} fontSize={14} color={T.sub} marginTop={10} lineHeight={20} textAlign="center">
            Strompulse tells you if there is light right now, at home, in your area or anywhere in your city. It keeps you safe with one-tap SOS and live journey sharing, and connects you with your community through news, Stromreels, Stromoments and chats.
          </TText>
        </YStack>

        {SECTIONS.map((s) => {
          const Icon = s.icon;
          const isOpen = open === s.key;
          return (
            <TouchableOpacity key={s.key} activeOpacity={0.9} onPress={() => toggle(s.key)} style={{ marginTop: 12 }} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
              <YStack backgroundColor={T.card} borderRadius={22} padding={16} {...T.shadow}>
                <XStack alignItems="center" gap={12}>
                  <YStack width={44} height={44} borderRadius={22} backgroundColor={T.accentSoft} alignItems="center" justifyContent="center">
                    <Icon size={22} color={T.accentText} weight="fill" />
                  </YStack>
                  <YStack flex={1}>
                    <TText fontFamily={F.b} fontSize={16} color={T.ink}>{s.title}</TText>
                    <TText fontFamily={F.r} fontSize={12.5} color={T.sub} marginTop={2}>{s.tagline}</TText>
                  </YStack>
                  <View style={{ transform: [{ rotate: isOpen ? "180deg" : "0deg" }] }}>
                    <CaretDown size={18} color={T.sub} weight="bold" />
                  </View>
                </XStack>
                {isOpen && (
                  <YStack marginTop={12} gap={10}>
                    {s.points.map((p) => (
                      <XStack key={p} gap={10} alignItems="flex-start">
                        <CheckCircle size={17} color={T.accent} weight="fill" style={{ marginTop: 1 }} />
                        <TText flex={1} fontFamily={F.r} fontSize={14} color={T.ink} lineHeight={20}>{p}</TText>
                      </XStack>
                    ))}
                  </YStack>
                )}
              </YStack>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

export default StrompulseFeaturesScreen;
