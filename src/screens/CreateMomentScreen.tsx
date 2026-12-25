// src/screens/CreateMomentScreen.tsx — add a Stromoment: one or more pictures, or a video up to 20 seconds.
// Each one can have its own caption. Everything disappears after 24 hours.
import React, { useEffect, useRef, useState } from "react";
import {
  View, Image, TouchableOpacity, TextInput, Keyboard, Pressable, ActivityIndicator, Alert, FlatList,
  Dimensions, StatusBar, BackHandler,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { MOMENT_MAX_SECONDS, MOMENT_MAX_MB, postMoment, momentErrorMessage } from "../utils/moments";
import { useKeyboardHeight } from "../utils/useKeyboardHeight";

type Item = { uri: string; type: "image" | "video"; mimeType?: string | null; duration?: number | null; size?: number | null; caption: string };

const { width: W } = Dimensions.get("window");
const secs = (d?: number | null) => (d ? (d > 1000 ? d / 1000 : d) : 0);
const tooLong = (i: Item) => i.type === "video" && secs(i.duration) > MOMENT_MAX_SECONDS + 0.5;
const tooBig = (i: Item) => !!i.size && i.size > MOMENT_MAX_MB * 1024 * 1024;

const PreviewVideo = ({ uri, active }: { uri: string; active: boolean }) => {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; });
  useEffect(() => { try { if (active) player.play(); else player.pause(); } catch {} }, [active, player]);
  return <VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="contain" nativeControls={false} />;
};

const Choice = ({ icon, title, body, onPress }: { icon: any; title: string; body: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
    <XStack alignItems="center" gap={14} backgroundColor="rgba(255,255,255,0.08)" borderRadius={20} padding={16} marginTop={12}>
      <YStack width={50} height={50} borderRadius={25} backgroundColor={GREEN} justifyContent="center" alignItems="center">
        <Feather name={icon} size={22} color="#FFF" />
      </YStack>
      <YStack flex={1}>
        <TText fontFamily={F.b} fontSize={16} color="#FFF">{title}</TText>
        <TText fontFamily={F.r} fontSize={12.5} color="rgba(255,255,255,0.7)" marginTop={2} lineHeight={17}>{body}</TText>
      </YStack>
      <Feather name="chevron-right" size={20} color="rgba(255,255,255,0.6)" />
    </XStack>
  </TouchableOpacity>
);

const CreateMomentScreen = ({ navigation }: any) => {
  useFreshFonts();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const kb = useKeyboardHeight();
  const list = useRef<FlatList<Item>>(null);
  const current = items[index];
  const bad = items.find((i) => tooLong(i) || tooBig(i));

  const leave = () => {
    if (busy) return true;
    if (!items.length) { navigation.goBack(); return true; }
    Alert.alert("Discard this moment?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.goBack() },
    ]);
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", leave);
    return () => sub.remove();
  }, [items.length, busy]);

  const add = (assets: ImagePicker.ImagePickerAsset[]) => {
    const got: Item[] = assets.map((a) => ({
      uri: a.uri, type: a.type === "video" ? "video" : "image", mimeType: a.mimeType, duration: a.duration, size: a.fileSize ?? null, caption: "",
    }));
    setItems((p) => {
      const all = [...p, ...got].slice(0, 10);
      setIndex(Math.min(p.length, all.length - 1));
      setTimeout(() => list.current?.scrollToIndex({ index: Math.min(p.length, all.length - 1), animated: false }), 60);
      return all;
    });
  };

  const camera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert("Allow camera", "Allow Strompulse to use the camera for Stromoments."); return; }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: (ImagePicker as any).MediaType ? (["images", "videos"] as any) : ImagePicker.MediaTypeOptions.All,
      videoMaxDuration: MOMENT_MAX_SECONDS, quality: 0.8,
    });
    if (!res.canceled && res.assets?.length) add(res.assets);
  };
  const pictures = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Allow access", "Allow Strompulse to use your photos for Stromoments."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: (ImagePicker as any).MediaType ? (["images"] as any) : ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true, selectionLimit: 10, quality: 0.8,
    });
    if (!res.canceled && res.assets?.length) add(res.assets);
  };
  const video = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Allow access", "Allow Strompulse to use your videos for Stromoments."); return; }
    // allowsEditing shows the trimmer, so a longer video can be cut to 20 seconds
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: (ImagePicker as any).MediaType ? (["videos"] as any) : ImagePicker.MediaTypeOptions.Videos,
      allowsEditing: true, videoMaxDuration: MOMENT_MAX_SECONDS, quality: 0.8,
    });
    if (!res.canceled && res.assets?.length) add(res.assets);
  };

  const removeCurrent = () => {
    setItems((p) => {
      const left = p.filter((_, i) => i !== index);
      setIndex(Math.max(0, Math.min(index, left.length - 1)));
      return left;
    });
  };
  const setCaption = (t: string) => setItems((p) => p.map((x, i) => (i === index ? { ...x, caption: t } : x)));

  const post = async () => {
    Keyboard.dismiss();
    if (!items.length) return;
    if (bad) {
      Alert.alert(tooLong(bad) ? "Video too long" : "File too big",
        tooLong(bad) ? `Videos can be up to ${MOMENT_MAX_SECONDS} seconds. Remove it, or choose it again with "A video" and trim it.` : `Each picture or video can be up to ${MOMENT_MAX_MB} MB.`);
      return;
    }
    try {
      for (let i = 0; i < items.length; i++) {
        setBusy(items.length > 1 ? `Posting ${i + 1} of ${items.length}…` : "Posting…");
        await postMoment(items[i]);
      }
      navigation.goBack();
    } catch (e) {
      Alert.alert("Couldn't post", momentErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  // ---------- nothing picked yet ----------
  if (!items.length) {
    return (
      <View style={{ flex: 1, backgroundColor: "#07110C", paddingTop: insets.top + 8, paddingHorizontal: 18 }}>
        <StatusBar barStyle="light-content" />
        <TouchableOpacity onPress={leave} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ alignSelf: "flex-start" }}>
          <Feather name="x" size={26} color="#FFF" />
        </TouchableOpacity>
        <TText fontFamily={F.b} fontSize={26} color="#FFF" marginTop={22}>New Stromoment</TText>
        <TText fontFamily={F.r} fontSize={14} color="rgba(255,255,255,0.75)" marginTop={6} lineHeight={20}>
          Share a moment with the people you chat with. It disappears after 24 hours.
        </TText>
        <YStack marginTop={14}>
          <Choice icon="camera" title="Camera" body={`Take a picture, or hold to record up to ${MOMENT_MAX_SECONDS} seconds`} onPress={camera} />
          <Choice icon="image" title="Pictures" body="Choose one or more (up to 10)" onPress={pictures} />
          <Choice icon="film" title="A video" body={`Up to ${MOMENT_MAX_SECONDS} seconds. You can trim a longer one.`} onPress={video} />
          <Choice icon="type" title="Text" body="Write something on a coloured background" onPress={() => navigation.replace("CreateTextMomentScreen")} />
        </YStack>
        <XStack marginTop={22} gap={8} alignItems="flex-start">
          <Feather name="lock" size={14} color="rgba(255,255,255,0.6)" style={{ marginTop: 2 }} />
          <TText fontFamily={F.r} fontSize={12.5} color="rgba(255,255,255,0.6)" flex={1} lineHeight={18}>
            Only people you have a chat or group with can see your moments. You can see who viewed them and delete them any time.
          </TText>
        </XStack>
      </View>
    );
  }

  // ---------- preview, captions, post ----------
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <StatusBar barStyle="light-content" />
      <Pressable style={{ flex: 1 }} onPress={Keyboard.dismiss} accessible={false}>
        <FlatList
          ref={list}
          data={items}
          horizontal
          pagingEnabled
          keyExtractor={(i, k) => `${i.uri}-${k}`}
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, i) => ({ length: W, offset: W * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / W))}
          renderItem={({ item, index: i }) => (
            <Pressable onPress={Keyboard.dismiss} style={{ width: W, flex: 1 }}>
              {item.type === "image" ? (
                <Image source={{ uri: item.uri }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
              ) : (
                <PreviewVideo uri={item.uri} active={i === index && !busy} />
              )}
            </Pressable>
          )}
        />
      </Pressable>

      {/* Top bar */}
      <XStack position="absolute" top={insets.top + 8} left={14} right={14} alignItems="center" justifyContent="space-between">
        <TouchableOpacity onPress={leave} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <YStack width={40} height={40} borderRadius={20} backgroundColor="rgba(0,0,0,0.45)" justifyContent="center" alignItems="center">
            <Feather name="x" size={22} color="#FFF" />
          </YStack>
        </TouchableOpacity>
        <XStack gap={10}>
          {items.length < 10 && (
            <TouchableOpacity onPress={() => Alert.alert("Add more", undefined, [
              { text: "Camera", onPress: camera }, { text: "Pictures", onPress: pictures }, { text: "A video", onPress: video }, { text: "Cancel", style: "cancel" },
            ])} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}>
              <YStack width={40} height={40} borderRadius={20} backgroundColor="rgba(0,0,0,0.45)" justifyContent="center" alignItems="center">
                <Feather name="plus" size={21} color="#FFF" />
              </YStack>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={removeCurrent} hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}>
            <YStack width={40} height={40} borderRadius={20} backgroundColor="rgba(0,0,0,0.45)" justifyContent="center" alignItems="center">
              <Feather name="trash-2" size={19} color="#FFF" />
            </YStack>
          </TouchableOpacity>
        </XStack>
      </XStack>

      {current && (tooLong(current) || tooBig(current)) && (
        <XStack position="absolute" top={insets.top + 60} left={14} right={14} backgroundColor="rgba(217,48,37,0.92)" borderRadius={14} padding={12} gap={8}>
          <Feather name="alert-circle" size={16} color="#FFF" style={{ marginTop: 1 }} />
          <TText fontFamily={F.m} fontSize={13} color="#FFF" flex={1} lineHeight={18}>
            {tooLong(current)
              ? `This video is ${Math.round(secs(current.duration))} seconds. Moments can be up to ${MOMENT_MAX_SECONDS} seconds: remove it and pick it again with "A video" to trim it.`
              : `This file is bigger than ${MOMENT_MAX_MB} MB.`}
          </TText>
        </XStack>
      )}

      {/* Bottom: thumbnails, caption, post */}
      {/* Sits on top of the keyboard while typing the caption */}
      <YStack position="absolute" left={0} right={0} bottom={kb} paddingBottom={kb ? 10 : insets.bottom + 10} paddingTop={10} backgroundColor={kb ? "rgba(0,0,0,0.85)" : "rgba(0,0,0,0.5)"}>
        {items.length > 1 && (
          <XStack paddingHorizontal={14} gap={8} marginBottom={10}>
            {items.map((it, i) => (
              <TouchableOpacity key={`${it.uri}-${i}`} onPress={() => { setIndex(i); list.current?.scrollToIndex({ index: i, animated: true }); }}>
                <YStack width={44} height={44} borderRadius={10} overflow="hidden" borderWidth={2} borderColor={i === index ? GREEN : "transparent"} backgroundColor="#222" justifyContent="center" alignItems="center">
                  {it.type === "image" ? <Image source={{ uri: it.uri }} style={{ width: "100%", height: "100%" }} /> : <Ionicons name="videocam" size={18} color="#FFF" />}
                </YStack>
              </TouchableOpacity>
            ))}
          </XStack>
        )}
        <XStack paddingHorizontal={12} gap={8} alignItems="flex-end">
          <TextInput
            value={current?.caption || ""}
            onChangeText={setCaption}
            placeholder="Add a caption…"
            placeholderTextColor="rgba(255,255,255,0.65)"
            maxLength={300}
            multiline
            style={{ flex: 1, minHeight: 46, maxHeight: 110, borderRadius: 23, backgroundColor: "rgba(255,255,255,0.14)", paddingHorizontal: 16, paddingTop: 13, paddingBottom: 12, fontFamily: F.r, fontSize: 15, color: "#FFF" }}
          />
          <TouchableOpacity onPress={post} disabled={!!busy} activeOpacity={0.85}>
            <XStack height={46} paddingHorizontal={18} borderRadius={23} backgroundColor={bad ? "#6B7570" : GREEN} alignItems="center" gap={6}>
              <TText fontFamily={F.b} fontSize={14.5} color="#FFF">Share</TText>
              <Ionicons name="send" size={16} color="#FFF" />
            </XStack>
          </TouchableOpacity>
        </XStack>
        <TText fontFamily={F.r} fontSize={11.5} color="rgba(255,255,255,0.6)" textAlign="center" marginTop={8}>
          Seen by people you chat with · gone in 24 hours
        </TText>
      </YStack>

      {!!busy && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator color="#FFF" size="large" />
          <TText fontFamily={F.b} fontSize={15} color="#FFF" marginTop={12}>{busy}</TText>
        </View>
      )}
    </View>
  );
};

export default CreateMomentScreen;
