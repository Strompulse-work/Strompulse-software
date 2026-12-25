// src/screens/SensorRequestScreen.tsx
// "Request a Strompulse sensor": the person fills in their name, address and email, then sends the
// request to Strompulse by email or WhatsApp. A copy is also saved in the sensor_requests table
// (if it exists) so no request gets lost. Opened from the Electricity tab — either the
// "Request a Strompulse sensor" card, or "Request a sensor for this area" after searching an area we don't cover.
import React, { useEffect, useRef, useState } from "react";
import { View, ScrollView, TextInput, TouchableOpacity, Linking, Alert, Image, Platform, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { XStack, YStack, Text as TText } from "tamagui";
import { ArrowLeft, EnvelopeSimple, WhatsappLogo, MapPin, User, At } from "phosphor-react-native";
import { F, useFreshFonts, useFresh } from "../theme/fresh";
import { supabase } from "../config/supabase";

const STROMPULSE_WHATSAPP = "2348136334468";
const STROMPULSE_EMAIL = "strompulse.de@gmail.com";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Outside the screen so the text box keeps focus while typing
const Field = ({ T, touched, scroller, icon, label, value, onChange, placeholder, ok, error, keyboard, multiline, y }: any) => (
  <YStack marginTop={16} onLayout={(e: any) => { y.current = e.nativeEvent.layout.y; }}>
    <TText fontFamily={F.b} fontSize={13} color={T.ink} marginBottom={7}>{label}</TText>
    <XStack backgroundColor={T.card} borderRadius={16} borderWidth={1.3} borderColor={touched && !ok ? T.danger : T.line} paddingHorizontal={14} alignItems={multiline ? "flex-start" : "center"} minHeight={52} paddingVertical={multiline ? 12 : 0}>
      {icon}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={T.sub}
        keyboardType={keyboard || "default"}
        autoCapitalize={keyboard === "email-address" ? "none" : "words"}
        autoCorrect={false}
        multiline={!!multiline}
        onFocus={() => setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, y.current - 20), animated: true }), 300)}
        style={{ flex: 1, marginLeft: 10, color: T.ink, fontFamily: F.r, fontSize: 15, paddingVertical: multiline ? 0 : 12, minHeight: multiline ? 60 : undefined, textAlignVertical: multiline ? "top" : "center" }}
      />
    </XStack>
    {touched && !ok && <TText fontFamily={F.r} fontSize={12} color={T.danger} marginTop={5}>{error}</TText>}
  </YStack>
);

const SensorRequestScreen = ({ navigation, route }: any) => {
  useFreshFonts();
  const T = useFresh();
  const insets = useSafeAreaInsets();
  const area: string = route?.params?.area || "";
  const city: string = route?.params?.city || "";

  const [name, setName] = useState("");
  const [address, setAddress] = useState(area ? `${area}${city ? `, ${city}` : ""}` : "");
  const [email, setEmail] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const scroller = useRef<ScrollView>(null);

  // Fill in what we already know about the person
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const u = data?.user;
        if (!u) return;
        setUserId(u.id);
        if (u.email) setEmail((e) => e || u.email!);
        const meta: any = u.user_metadata || {};
        let full = meta.full_name || meta.name || "";
        if (!full) {
          const { data: prof } = await supabase.from("profiles").select("*").eq("id", u.id).maybeSingle();
          const p: any = prof || {};
          full = p.full_name || p.name || p.display_name || p.username || "";
        }
        if (full) setName((n) => n || String(full));
      } catch { /* the person can type it */ }
    })();
  }, []);

  const nameOk = name.trim().length >= 2;
  const addressOk = address.trim().length >= 5;
  const emailOk = EMAIL_RE.test(email.trim());
  const ready = nameOk && addressOk && emailOk;

  const message = () =>
    `Hello Strompulse,\n\nI would like to request a Strompulse sensor${area ? ` for ${area}` : ""}.\n\n` +
    `Name: ${name.trim()}\nAddress: ${address.trim()}\nEmail: ${email.trim()}\n\nPlease get back to me. Thank you.`;

  // Best effort: keep a copy in the database (ignored if the table isn't there)
  const saveCopy = async (via: "email" | "whatsapp") => {
    try {
      await supabase.from("sensor_requests").insert({
        user_id: userId, name: name.trim(), address: address.trim(), email: email.trim(),
        area: area || null, city: city || null, sent_via: via,
      });
    } catch { /* not critical */ }
  };

  const check = () => {
    setTouched(true);
    if (!ready) {
      Alert.alert("Almost there", !nameOk ? "Please add your name." : !addressOk ? "Please add your address." : "Please add a valid email address.");
      return false;
    }
    return true;
  };

  const sendEmail = async () => {
    if (!check()) return;
    saveCopy("email");
    const subject = encodeURIComponent(area ? `Sensor request: ${area}` : "Strompulse sensor request");
    Linking.openURL(`mailto:${STROMPULSE_EMAIL}?subject=${subject}&body=${encodeURIComponent(message())}`)
      .then(() => navigation.goBack())
      .catch(() => Alert.alert("No email app", `Please email us at ${STROMPULSE_EMAIL}`));
  };
  const sendWhatsApp = async () => {
    if (!check()) return;
    saveCopy("whatsapp");
    const text = encodeURIComponent(message());
    Linking.openURL(`whatsapp://send?phone=${STROMPULSE_WHATSAPP}&text=${text}`)
      .catch(() => Linking.openURL(`https://wa.me/${STROMPULSE_WHATSAPP}?text=${text}`))
      .then(() => navigation.goBack())
      .catch(() => Alert.alert("WhatsApp not found", `Please email us at ${STROMPULSE_EMAIL} instead.`));
  };

  const yName = useRef(0), yAddress = useRef(0), yEmail = useRef(0);

  return (
    <View style={{ flex: 1, backgroundColor: T.page }}>
      <XStack paddingTop={insets.top + 8} paddingHorizontal={16} paddingBottom={10} alignItems="center" gap={12}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel="Back">
          <YStack width={40} height={40} borderRadius={20} backgroundColor={T.card} alignItems="center" justifyContent="center" {...T.shadow}>
            <ArrowLeft size={20} color={T.ink} weight="bold" />
          </YStack>
        </TouchableOpacity>
        <TText fontFamily={F.b} fontSize={19} color={T.ink} letterSpacing={-0.4}>Request a sensor</TText>
      </XStack>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={scroller} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
          <XStack marginTop={6} backgroundColor={T.card} borderRadius={22} padding={14} gap={14} alignItems="center" {...T.shadow}>
            <YStack width={58} height={76} borderRadius={14} backgroundColor="#FFFFFF" overflow="hidden" alignItems="center" justifyContent="center">
              <Image source={require("../../assets/images/stromdevice.jpg")} style={{ width: 58, height: 76 }} resizeMode="contain" />
            </YStack>
            <YStack flex={1}>
              <TText fontFamily={F.b} fontSize={16} color={T.ink}>{area ? `A sensor for ${area}` : "Strompulse sensor"}</TText>
              <TText fontFamily={F.r} fontSize={12.5} color={T.sub} marginTop={3} lineHeight={17}>
                Live electricity status for your home, shop or area. Tell us where you are and we'll get back to you.
              </TText>
            </YStack>
          </XStack>

          <Field T={T} touched={touched} scroller={scroller} y={yName} label="Your name" value={name} onChange={setName} placeholder="e.g. Tolu Adebayo" ok={nameOk} error="Please add your name."
            icon={<User size={18} color={T.sub} weight="bold" />} />
          <Field T={T} touched={touched} scroller={scroller} y={yAddress} label="Your address" value={address} onChange={setAddress} placeholder="House number, street, area, city" ok={addressOk} error="Please add your address."
            icon={<MapPin size={18} color={T.sub} weight="bold" />} multiline />
          <Field T={T} touched={touched} scroller={scroller} y={yEmail} label="Your email" value={email} onChange={setEmail} placeholder="you@example.com" ok={emailOk} error="Please add a valid email address."
            icon={<At size={18} color={T.sub} weight="bold" />} keyboard="email-address" />

          <TText fontFamily={F.r} fontSize={12} color={T.sub} marginTop={14} lineHeight={17}>
            We only use these details to reply to your request.
          </TText>

          <TouchableOpacity activeOpacity={0.88} onPress={sendEmail} style={{ marginTop: 20 }}>
            <XStack height={52} borderRadius={26} backgroundColor={T.primary} alignItems="center" justifyContent="center" gap={8} opacity={ready ? 1 : 0.55}>
              <EnvelopeSimple size={19} color="#FFFFFF" weight="bold" />
              <TText fontFamily={F.b} fontSize={15} color="#FFFFFF">Send request by email</TText>
            </XStack>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.88} onPress={sendWhatsApp} style={{ marginTop: 10 }}>
            <XStack height={52} borderRadius={26} borderWidth={1.5} borderColor={T.accent} backgroundColor={T.card} alignItems="center" justifyContent="center" gap={8} opacity={ready ? 1 : 0.55}>
              <WhatsappLogo size={19} color={T.accentText} weight="fill" />
              <TText fontFamily={F.b} fontSize={15} color={T.accentText}>Send on WhatsApp</TText>
            </XStack>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export default SensorRequestScreen;
