// src/screens/CreateReelScreen.tsx — post a new Stromreel, or edit one of mine.
// One page: pick or record the video → watch it → pick a cover → caption, topic and place → Post.
// Params: { edit?: Reel }  (editing changes the words only, the video stays)
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View, ScrollView, TouchableOpacity, TextInput, KeyboardAvoidingView, ActivityIndicator, Alert, Keyboard, Image, Pressable, BackHandler,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useVideoPlayer, VideoView } from "expo-video";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { exactPlaceName } from "../utils/place";
import { Reel, REEL_TOPICS, REEL_MAX_MB, REEL_MAX_SECONDS, postReel, editReel, reelErrorMessage } from "../utils/reels";

// Thumbnails come from a native module that older app builds don't have
let VideoThumbnails: typeof import("expo-video-thumbnails") | null = null;
try { VideoThumbnails = require("expo-video-thumbnails"); } catch { VideoThumbnails = null; }

type Picked = { uri: string; mimeType?: string | null; duration?: number | null; size?: number | null; width?: number; height?: number };

const INK = "#0B0F0D";
const MUTED = "#6B7570";
const LINE = "#E3E8E6";
const SOFT = "#F3F6F5";
const RED = "#D93025";

const secs = (d?: number | null) => (d ? (d > 1000 ? d / 1000 : d) : 0);
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const fmtMB = (b?: number | null) => (b ? `${(b / 1024 / 1024).toFixed(b > 10 * 1024 * 1024 ? 0 : 1)} MB` : null);

const GUIDELINES: [string, string][] = [
  ["film", `Videos up to ${REEL_MAX_MB} MB and ${REEL_MAX_SECONDS / 60} minutes. Bigger videos can't be posted.`],
  ["smartphone", "Hold your phone upright. Tall videos fill the whole screen."],
  ["map-pin", "Show real things happening in Nigeria and say where it is."],
  ["shield", "No violence, blood, nudity, hate or fake news."],
  ["eye-off", "Don't show people's plate numbers, homes or children's faces without permission."],
  ["alert-triangle", "In an emergency, call for help first (112). Post later."],
];

const Section = ({ title, hint, children, onLayout }: { title: string; hint?: string; children: React.ReactNode; onLayout?: (y: number) => void }) => (
  <YStack marginTop={22} onLayout={onLayout ? (e) => onLayout(e.nativeEvent.layout.y) : undefined}>
    <XStack alignItems="baseline" justifyContent="space-between">
      <TText fontFamily={F.b} fontSize={15} color={INK}>{title}</TText>
      {!!hint && <TText fontFamily={F.r} fontSize={12} color={MUTED}>{hint}</TText>}
    </XStack>
    <YStack marginTop={10}>{children}</YStack>
  </YStack>
);

const BigChoice = ({ icon, title, body, onPress }: { icon: any; title: string; body: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={{ flex: 1 }}>
    <YStack backgroundColor={SOFT} borderRadius={20} padding={16} height={170} justifyContent="space-between" borderWidth={1} borderColor={LINE}>
      <YStack width={48} height={48} borderRadius={24} backgroundColor={GREEN} justifyContent="center" alignItems="center">
        <Feather name={icon} size={22} color="#FFF" />
      </YStack>
      <YStack>
        <TText fontFamily={F.b} fontSize={15.5} color={INK}>{title}</TText>
        <TText fontFamily={F.r} fontSize={12.5} color={MUTED} marginTop={3} lineHeight={17}>{body}</TText>
      </YStack>
    </YStack>
  </TouchableOpacity>
);

const CreateReelScreen = ({ navigation, route }: any) => {
  useFreshFonts();
  const insets = useSafeAreaInsets();
  const editing: Reel | undefined = route.params?.edit;

  const [picked, setPicked] = useState<Picked | null>(null);
  const [caption, setCaption] = useState(editing?.caption || "");
  const [topic, setTopic] = useState<string | null>(editing?.topic || null);
  const [place, setPlace] = useState(editing?.place || "");
  const [locating, setLocating] = useState(false);
  const [covers, setCovers] = useState<string[]>([]);
  const [cover, setCover] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(!editing);
  // The box being typed in scrolls up above the keyboard
  const scroller = useRef<ScrollView>(null);
  const spots = useRef<{ caption?: number; place?: number }>({});
  const bringIntoView = (k: "caption" | "place") =>
    setTimeout(() => { const y = spots.current[k]; if (y != null) scroller.current?.scrollTo({ y: Math.max(0, y - 16), animated: true }); }, 300);

  const videoUri = editing ? editing.video_url : picked?.uri || null;
  const player = useVideoPlayer(videoUri, (p) => { p.loop = true; p.play(); });
  useEffect(() => { try { player.muted = muted; } catch {} }, [muted, player]);
  useEffect(() => { try { if (paused || busy) player.pause(); else player.play(); } catch {} }, [paused, busy, player]);

  const duration = secs(picked?.duration);
  const tooBig = !!picked?.size && picked.size > REEL_MAX_MB * 1024 * 1024;
  const tooLong = duration > REEL_MAX_SECONDS + 1;
  const dirty = editing
    ? caption !== (editing.caption || "") || (topic || null) !== (editing.topic || null) || place !== (editing.place || "")
    : !!picked || !!caption.trim();

  // Cover choices: 4 frames from the video
  useEffect(() => {
    setCovers([]); setCover(null);
    if (!picked || !VideoThumbnails) return;
    let off = false;
    (async () => {
      const total = Math.max(1, duration || 4);
      const times = [0.05, 0.3, 0.55, 0.8].map((f) => Math.round(total * f * 1000));
      const out: string[] = [];
      for (const time of times) {
        try {
          const t = await VideoThumbnails!.getThumbnailAsync(picked.uri, { time, quality: 0.7 });
          if (off) return;
          out.push(t.uri);
          setCovers([...out]);
          if (out.length === 1) setCover(t.uri);
        } catch {}
      }
    })();
    return () => { off = true; };
  }, [picked?.uri]);

  // Leaving with unsaved work → ask first
  const leave = () => {
    if (busy) return true;
    if (!dirty) { navigation.goBack(); return true; }
    Alert.alert(editing ? "Discard changes?" : "Discard this reel?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.goBack() },
    ]);
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", leave);
    return () => sub.remove();
  }, [dirty, busy]);

  const mediaVideos = (ImagePicker as any).MediaType ? (["videos"] as any) : ImagePicker.MediaTypeOptions.Videos;
  const take = (a: ImagePicker.ImagePickerAsset) => {
    setPaused(false);
    setPicked({ uri: a.uri, mimeType: a.mimeType, duration: a.duration, size: a.fileSize ?? null, width: a.width, height: a.height });
  };
  const pickVideo = async () => {
    Keyboard.dismiss();
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Allow access", "Allow Strompulse to use your videos so you can post a reel."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: mediaVideos, videoMaxDuration: REEL_MAX_SECONDS, quality: 0.8 });
    if (!res.canceled && res.assets?.length) take(res.assets[0]);
  };
  const recordVideo = async () => {
    Keyboard.dismiss();
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert("Allow camera", "Allow Strompulse to use the camera to record a reel."); return; }
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: mediaVideos, videoMaxDuration: REEL_MAX_SECONDS, quality: 0.8 });
    if (!res.canceled && res.assets?.length) take(res.assets[0]);
  };

  const useMyLocation = async () => {
    Keyboard.dismiss();
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { Alert.alert("Location is off", "Allow location, or type the place yourself."); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const name = await exactPlaceName(pos.coords.latitude, pos.coords.longitude, 6000);
      if (name) setPlace(name.slice(0, 60));
      else Alert.alert("Couldn't find the place", "Type it yourself, e.g. Bodija, Ibadan.");
    } catch {
      Alert.alert("Couldn't find the place", "Type it yourself, e.g. Bodija, Ibadan.");
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    Keyboard.dismiss();
    if (!editing && !picked) { Alert.alert("Add a video", "Record a video or choose one from your gallery."); return; }
    if (tooBig) { Alert.alert("Video too big", `This video is ${fmtMB(picked?.size)}. Reels can be up to ${REEL_MAX_MB} MB. Record a shorter one, or trim it in your gallery first.`); return; }
    if (tooLong) { Alert.alert("Video too long", `Reels can be up to ${REEL_MAX_SECONDS / 60} minutes. Trim it in your gallery first.`); return; }
    if (!caption.trim()) { Alert.alert("Add a caption", "Say what is happening in the video."); return; }
    try {
      if (editing) {
        setBusy("Saving…");
        await editReel(editing, { caption, place: place.trim() || null, topic });
        navigation.goBack();
        return;
      }
      setBusy("Uploading your video…");
      await postReel({ ...picked!, caption, place: place.trim() || null, topic, thumbUri: cover, onProgress: setBusy });
      navigation.goBack();
      setTimeout(() => Alert.alert("Posted", "Your reel is live on Stromreels."), 400);
    } catch (e) {
      Alert.alert(editing ? "Couldn't save" : "Couldn't post", reelErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const canSubmit = !busy && (editing ? dirty && !!caption.trim() : !!picked && !!caption.trim() && !tooBig && !tooLong);
  const info = useMemo(() => [duration ? fmtTime(duration) : null, fmtMB(picked?.size)].filter(Boolean).join(" · "), [duration, picked?.size]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: "#FFF" }} behavior="padding">
      {/* Header */}
      <XStack alignItems="center" justifyContent="space-between" paddingHorizontal={14} paddingTop={insets.top + 6} paddingBottom={10} borderBottomWidth={1} borderColor="#EEF1F0">
        <TouchableOpacity onPress={leave} disabled={!!busy} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Close">
          <Feather name="x" size={25} color={INK} />
        </TouchableOpacity>
        <TText fontFamily={F.b} fontSize={17} color={INK}>{editing ? "Edit reel" : "New Stromreel"}</TText>
        <TouchableOpacity onPress={submit} disabled={!canSubmit} activeOpacity={0.85}>
          <XStack height={36} paddingHorizontal={18} borderRadius={18} backgroundColor={canSubmit ? GREEN : "#CFD8D4"} alignItems="center">
            <TText fontFamily={F.b} fontSize={14} color="#FFF">{editing ? "Save" : "Post"}</TText>
          </XStack>
        </TouchableOpacity>
      </XStack>

      <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {/* Tapping anywhere outside a text box closes the keyboard */}
        <Pressable onPress={Keyboard.dismiss} style={{ paddingHorizontal: 16 }} accessible={false}>
          {/* 1. The video */}
          {!videoUri ? (
            <YStack marginTop={18}>
              <TText fontFamily={F.b} fontSize={22} color={INK}>Show what's happening</TText>
              <TText fontFamily={F.r} fontSize={14} color={MUTED} marginTop={4} lineHeight={20}>Record it now or pick a video from your phone. People across Nigeria will see it on Stromreels.</TText>
              <XStack gap={12} marginTop={18}>
                <BigChoice icon="video" title="Record a video" body={`Up to ${REEL_MAX_SECONDS / 60} minutes`} onPress={recordVideo} />
                <BigChoice icon="image" title="From gallery" body={`Up to ${REEL_MAX_MB} MB`} onPress={pickVideo} />
              </XStack>
            </YStack>
          ) : (
            <XStack marginTop={18} gap={14}>
              <TouchableOpacity activeOpacity={0.95} onPress={() => setPaused((p) => !p)}>
                <YStack width={150} height={266} borderRadius={18} overflow="hidden" backgroundColor="#000">
                  <VideoView player={player} style={{ width: 150, height: 266 }} contentFit="cover" nativeControls={false} />
                  {paused && (
                    <YStack position="absolute" top={0} left={0} right={0} bottom={0} justifyContent="center" alignItems="center">
                      <YStack width={52} height={52} borderRadius={26} backgroundColor="rgba(0,0,0,0.4)" justifyContent="center" alignItems="center">
                        <Ionicons name="play" size={28} color="#FFF" style={{ marginLeft: 3 }} />
                      </YStack>
                    </YStack>
                  )}
                  <TouchableOpacity onPress={() => setMuted((m) => !m)} style={{ position: "absolute", right: 8, bottom: 8 }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <YStack width={30} height={30} borderRadius={15} backgroundColor="rgba(0,0,0,0.45)" justifyContent="center" alignItems="center">
                      <Ionicons name={muted ? "volume-mute" : "volume-high"} size={16} color="#FFF" />
                    </YStack>
                  </TouchableOpacity>
                </YStack>
              </TouchableOpacity>
              <YStack flex={1} justifyContent="space-between" paddingVertical={4}>
                <YStack>
                  <TText fontFamily={F.b} fontSize={15} color={INK}>{editing ? "Your reel" : "Your video"}</TText>
                  {!!info && <TText fontFamily={F.m} fontSize={13} color={MUTED} marginTop={4}>{info}</TText>}
                  {editing && <TText fontFamily={F.r} fontSize={12.5} color={MUTED} marginTop={6} lineHeight={17}>You can change the caption, topic and place. To change the video, delete this reel and post a new one.</TText>}
                  {tooBig && (
                    <XStack marginTop={10} gap={6} backgroundColor="#FDECEA" padding={10} borderRadius={12}>
                      <Feather name="alert-circle" size={15} color={RED} style={{ marginTop: 1 }} />
                      <TText fontFamily={F.m} fontSize={12.5} color={RED} flex={1} lineHeight={17}>Too big ({fmtMB(picked?.size)}). The limit is {REEL_MAX_MB} MB. Pick a shorter video or trim it first.</TText>
                    </XStack>
                  )}
                  {tooLong && !tooBig && (
                    <XStack marginTop={10} gap={6} backgroundColor="#FDECEA" padding={10} borderRadius={12}>
                      <Feather name="alert-circle" size={15} color={RED} style={{ marginTop: 1 }} />
                      <TText fontFamily={F.m} fontSize={12.5} color={RED} flex={1} lineHeight={17}>Too long. Reels can be up to {REEL_MAX_SECONDS / 60} minutes.</TText>
                    </XStack>
                  )}
                </YStack>
                {!editing && (
                  <YStack gap={8}>
                    <TouchableOpacity onPress={pickVideo} activeOpacity={0.85}>
                      <XStack height={40} borderRadius={20} borderWidth={1} borderColor={LINE} alignItems="center" justifyContent="center" gap={6}>
                        <Feather name="image" size={15} color={INK} />
                        <TText fontFamily={F.b} fontSize={13} color={INK}>Choose another</TText>
                      </XStack>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={recordVideo} activeOpacity={0.85}>
                      <XStack height={40} borderRadius={20} borderWidth={1} borderColor={LINE} alignItems="center" justifyContent="center" gap={6}>
                        <Feather name="video" size={15} color={INK} />
                        <TText fontFamily={F.b} fontSize={13} color={INK}>Record again</TText>
                      </XStack>
                    </TouchableOpacity>
                  </YStack>
                )}
              </YStack>
            </XStack>
          )}

          {/* 2. Cover picture */}
          {!editing && covers.length > 0 && (
            <Section title="Cover picture" hint="Shown before your video plays">
              <XStack gap={10}>
                {covers.map((u) => {
                  const on = cover === u;
                  return (
                    <TouchableOpacity key={u} onPress={() => setCover(u)} activeOpacity={0.85}>
                      <YStack width={64} height={100} borderRadius={12} overflow="hidden" borderWidth={on ? 3 : 1} borderColor={on ? GREEN : LINE}>
                        <Image source={{ uri: u }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                        {on && (
                          <YStack position="absolute" top={4} right={4} width={18} height={18} borderRadius={9} backgroundColor={GREEN} justifyContent="center" alignItems="center">
                            <Feather name="check" size={12} color="#FFF" />
                          </YStack>
                        )}
                      </YStack>
                    </TouchableOpacity>
                  );
                })}
              </XStack>
            </Section>
          )}

          {/* 3. Caption */}
          <Section title="Caption" hint={`${caption.length}/500`} onLayout={(y) => { spots.current.caption = y; }}>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              onFocus={() => bringIntoView("caption")}
              placeholder="What is happening? e.g. Heavy traffic at Challenge, use Ring Road instead"
              placeholderTextColor="#9AA5A0"
              multiline
              maxLength={500}
              style={{ minHeight: 96, borderWidth: 1, borderColor: LINE, borderRadius: 16, padding: 14, paddingTop: 12, fontFamily: F.r, fontSize: 15, color: INK, textAlignVertical: "top" }}
            />
          </Section>

          {/* 4. Topic */}
          <Section title="Topic" hint="Helps people find it">
            <XStack flexWrap="wrap" gap={8}>
              {REEL_TOPICS.map((t) => {
                const on = topic === t;
                return (
                  <TouchableOpacity key={t} onPress={() => { Keyboard.dismiss(); setTopic(on ? null : t); }} activeOpacity={0.85}>
                    <XStack height={34} paddingHorizontal={14} borderRadius={17} alignItems="center" backgroundColor={on ? GREEN : SOFT} borderWidth={1} borderColor={on ? GREEN : LINE}>
                      <TText fontFamily={F.b} fontSize={13} color={on ? "#FFF" : INK}>#{t}</TText>
                    </XStack>
                  </TouchableOpacity>
                );
              })}
            </XStack>
          </Section>

          {/* 5. Place */}
          <Section title="Where is this?" onLayout={(y) => { spots.current.place = y; }}>
            <XStack alignItems="center" borderWidth={1} borderColor={LINE} borderRadius={16} paddingHorizontal={14} height={50} gap={8}>
              <Feather name="map-pin" size={16} color={GREEN} />
              <TextInput value={place} onChangeText={setPlace} onFocus={() => bringIntoView("place")} placeholder="e.g. Bodija, Ibadan" placeholderTextColor="#9AA5A0" maxLength={60}
                style={{ flex: 1, fontFamily: F.r, fontSize: 15, color: INK }} returnKeyType="done" />
              {!!place && (
                <TouchableOpacity onPress={() => setPlace("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Feather name="x-circle" size={16} color="#9AA5A0" />
                </TouchableOpacity>
              )}
            </XStack>
            <TouchableOpacity onPress={useMyLocation} disabled={locating} activeOpacity={0.85} style={{ alignSelf: "flex-start", marginTop: 10 }}>
              <XStack alignItems="center" gap={6} height={34} paddingHorizontal={12} borderRadius={17} backgroundColor="#E7F8F1">
                {locating ? <ActivityIndicator size="small" color={GREEN} /> : <Ionicons name="navigate" size={14} color={GREEN} />}
                <TText fontFamily={F.b} fontSize={13} color={GREEN}>Use where I am now</TText>
              </XStack>
            </TouchableOpacity>
          </Section>

          {/* 6. Guidelines */}
          <YStack marginTop={24} backgroundColor={SOFT} borderRadius={18} padding={14}>
            <TouchableOpacity onPress={() => setShowRules((s) => !s)} activeOpacity={0.8}>
              <XStack alignItems="center" justifyContent="space-between">
                <XStack alignItems="center" gap={8}>
                  <Feather name="info" size={16} color={GREEN} />
                  <TText fontFamily={F.b} fontSize={14} color={INK}>Before you post</TText>
                </XStack>
                <Feather name={showRules ? "chevron-up" : "chevron-down"} size={18} color={MUTED} />
              </XStack>
            </TouchableOpacity>
            {showRules && GUIDELINES.map(([icon, text]) => (
              <XStack key={text} gap={10} marginTop={12} alignItems="flex-start">
                <Feather name={icon as any} size={15} color={icon === "film" ? "#B26A00" : MUTED} style={{ marginTop: 2 }} />
                <TText fontFamily={icon === "film" ? F.b : F.r} fontSize={13} color={icon === "film" ? "#B26A00" : INK} flex={1} lineHeight={19}>{text}</TText>
              </XStack>
            ))}
          </YStack>
          {!editing && (
            <TText fontFamily={F.r} fontSize={12} color={MUTED} marginTop={12} lineHeight={17}>
              Your name and photo show on the reel. You can edit the caption, topic and place later, or delete the reel any time.
            </TText>
          )}
        </Pressable>
      </ScrollView>

      {/* Uploading */}
      {!!busy && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", alignItems: "center", padding: 30 }}>
          <YStack backgroundColor="#FFF" borderRadius={20} padding={22} alignItems="center" width="100%" maxWidth={320}>
            <ActivityIndicator color={GREEN} size="large" />
            <TText fontFamily={F.b} fontSize={15.5} color={INK} marginTop={12} textAlign="center">{busy}</TText>
            {!editing && <TText fontFamily={F.r} fontSize={12.5} color={MUTED} marginTop={6} textAlign="center" lineHeight={17}>Keep Strompulse open until it's done. Big videos take longer on slow networks.</TText>}
          </YStack>
        </View>
      )}
    </KeyboardAvoidingView>
  );
};

export default CreateReelScreen;
