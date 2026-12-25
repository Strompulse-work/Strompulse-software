// src/screens/CreateTextMomentScreen.tsx — a TEXT Stromoment, like a WhatsApp text status:
// type on a coloured background, tap the palette to change the colour, "Aa" to change the font, then share.
import React, { useEffect, useRef, useState } from "react";
import { View, TextInput, TouchableOpacity, StatusBar, ActivityIndicator, Alert, BackHandler, Pressable, Keyboard } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, useFreshFonts } from "../theme/fresh";
import { useKeyboardHeight } from "../utils/useKeyboardHeight";
import { MOMENT_BACKGROUNDS, MOMENT_FONTS, MOMENT_TEXT_MAX, momentFontFamily, postTextMoment, momentErrorMessage } from "../utils/moments";

const CreateTextMomentScreen = ({ navigation }: any) => {
  useFreshFonts();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardHeight();
  const [text, setText] = useState("");
  const [bg, setBg] = useState(MOMENT_BACKGROUNDS[0]);
  const [font, setFont] = useState(MOMENT_FONTS[0].key);
  const [showColours, setShowColours] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<TextInput>(null);

  useEffect(() => { const t = setTimeout(() => input.current?.focus(), 350); return () => clearTimeout(t); }, []);

  const leave = () => {
    if (busy) return true;
    if (!text.trim()) { navigation.goBack(); return true; }
    Alert.alert("Discard this moment?", undefined, [
      { text: "Keep writing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.goBack() },
    ]);
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", leave);
    return () => sub.remove();
  }, [text, busy]);

  const nextFont = () => {
    const i = MOMENT_FONTS.findIndex((f) => f.key === font);
    setFont(MOMENT_FONTS[(i + 1) % MOMENT_FONTS.length].key);
  };

  const share = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await postTextMoment({ text, bg, font });
      navigation.goBack();
    } catch (e) {
      Alert.alert("Couldn't share", momentErrorMessage(e));
      setBusy(false);
    }
  };

  const len = text.length;
  const size = len < 40 ? 34 : len < 90 ? 28 : len < 160 ? 23 : 19;
  const fontLabel = MOMENT_FONTS.find((f) => f.key === font)?.label || "Clean";
  const ready = !!text.trim();

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <StatusBar barStyle="light-content" />
      <Pressable style={{ flex: 1 }} onPress={() => { setShowColours(false); input.current?.focus(); }} accessible={false}>
        <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 26, paddingTop: insets.top + 70, paddingBottom: kb + 110 }}>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            placeholder="Type a status"
            placeholderTextColor="rgba(255,255,255,0.6)"
            maxLength={MOMENT_TEXT_MAX}
            multiline
            textAlign="center"
            selectionColor="#FFFFFF"
            style={{ color: "#FFFFFF", fontFamily: momentFontFamily(font), fontSize: size, lineHeight: size * 1.3, textAlign: "center", textAlignVertical: "center", maxHeight: "100%" }}
          />
        </View>
      </Pressable>

      {/* Top: close · font · colour */}
      <XStack position="absolute" top={insets.top + 8} left={14} right={14} alignItems="center" justifyContent="space-between">
        <TouchableOpacity onPress={leave} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Close">
          <YStack width={42} height={42} borderRadius={21} backgroundColor="rgba(0,0,0,0.25)" justifyContent="center" alignItems="center">
            <Feather name="x" size={22} color="#FFF" />
          </YStack>
        </TouchableOpacity>
        <XStack gap={10}>
          <TouchableOpacity onPress={nextFont} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} accessibilityLabel={`Font: ${fontLabel}. Tap to change`}>
            <XStack height={42} paddingHorizontal={14} borderRadius={21} backgroundColor="rgba(0,0,0,0.25)" alignItems="center" gap={6}>
              <TText fontFamily={momentFontFamily(font)} fontSize={17} color="#FFF">Aa</TText>
              <TText fontFamily={F.m} fontSize={12} color="rgba(255,255,255,0.85)">{fontLabel}</TText>
            </XStack>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowColours((s) => !s)} hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }} accessibilityLabel="Change background colour">
            <YStack width={42} height={42} borderRadius={21} backgroundColor="rgba(0,0,0,0.25)" justifyContent="center" alignItems="center">
              <Ionicons name="color-palette" size={21} color="#FFF" />
            </YStack>
          </TouchableOpacity>
        </XStack>
      </XStack>

      {showColours && (
        <XStack position="absolute" top={insets.top + 60} left={14} right={14} flexWrap="wrap" gap={10} justifyContent="center" backgroundColor="rgba(0,0,0,0.3)" borderRadius={20} padding={12}>
          {MOMENT_BACKGROUNDS.map((c) => (
            <TouchableOpacity key={c} onPress={() => setBg(c)} accessibilityLabel={`Colour ${c}`}>
              <YStack width={34} height={34} borderRadius={17} backgroundColor={c} borderWidth={c === bg ? 3 : 1.5} borderColor={c === bg ? "#FFFFFF" : "rgba(255,255,255,0.5)"} />
            </TouchableOpacity>
          ))}
        </XStack>
      )}

      {/* Bottom: count + share, above the keyboard */}
      <XStack position="absolute" left={14} right={14} bottom={kb ? kb + 10 : insets.bottom + 14} alignItems="center" justifyContent="space-between">
        <TText fontFamily={F.m} fontSize={12} color="rgba(255,255,255,0.75)">{len}/{MOMENT_TEXT_MAX} · gone in 24 hours</TText>
        <TouchableOpacity onPress={() => { Keyboard.dismiss(); share(); }} disabled={!ready || busy} activeOpacity={0.85}>
          <XStack height={48} paddingHorizontal={20} borderRadius={24} backgroundColor={ready ? "#FFFFFF" : "rgba(255,255,255,0.4)"} alignItems="center" gap={7}>
            {busy ? <ActivityIndicator color={bg} /> : (
              <>
                <TText fontFamily={F.b} fontSize={15} color={bg}>Share</TText>
                <Ionicons name="send" size={16} color={bg} />
              </>
            )}
          </XStack>
        </TouchableOpacity>
      </XStack>
    </View>
  );
};

export default CreateTextMomentScreen;
