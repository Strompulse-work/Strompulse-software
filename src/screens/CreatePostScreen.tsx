// src/screens/CreatePostScreen.tsx — "What's on your mind?" (new post or edit), like Threads / X.
// Write anything — sports, music, politics, power, security… Pick a topic if you like (General by default).
// Posts go to everyone, or to one of your city communities.
// Params: { communityId?: string } to create, or { editPost: Post } to edit
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, TouchableOpacity, TextInput, ActivityIndicator, Alert, ScrollView, Image,
  KeyboardAvoidingView, BackHandler,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { GradientFill } from "../components/GreenGradient";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import {
  Community, Post, PostCategory, PostMedia, PickedAsset, CATEGORIES, myCommunities, createPost, editPost,
  uploadMedia, hasAcceptedGuidelines, acceptGuidelines, looksAbusive, communityErrorMessage, MAX_IMAGES, MAX_VIDEO_SECONDS, MAX_FILE_MB,
  ensureNigeriaCommunity, splitPostText,
} from "../utils/communities";
import { getMyUserId } from "../utils/chat";
import { useCColors, GREEN, Avatar } from "../components/community/ui";

type Attachment = { local?: PickedAsset; saved?: PostMedia; type: "image" | "video"; uri: string; key: string };
const NIGERIA = "nigeria";

// Works on old and new expo-image-picker versions
const mediaTypes = (kind: "images" | "videos"): any =>
  (ImagePicker as any).MediaType ? [kind] : kind === "images" ? ImagePicker.MediaTypeOptions.Images : ImagePicker.MediaTypeOptions.Videos;

const CreatePostScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const editing: Post | undefined = route.params?.editPost;

  const [communities, setCommunities] = useState<Community[]>([]);
  // Where it goes: everyone (default) or one of my city communities
  const [target, setTarget] = useState<string>(editing?.community_id || route.params?.communityId || NIGERIA);
  const [category, setCategory] = useState<PostCategory>(editing?.category || route.params?.category || "general");
  const [text, setText] = useState(editing ? [editing.title, editing.body || ""].filter(Boolean).join("\n") : "");
  const [attachments, setAttachments] = useState<Attachment[]>(
    (editing?.media || []).map((m, i) => ({ saved: m, type: m.type, uri: m.url, key: `s${i}` }))
  );
  const [commentsEnabled, setCommentsEnabled] = useState(editing ? editing.comments_enabled : true);
  const [posting, setPosting] = useState(false);
  const [progress, setProgress] = useState("");
  const [me, setMe] = useState<{ id: string | null; name: string }>({ id: null, name: "You" });
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    getMyUserId().then((id) => setMe((p) => ({ ...p, id })));
    AsyncStorage.getItem("global_name").then((n) => n && setMe((p) => ({ ...p, name: n })));
    if (editing) return;
    // Only city communities (and the nationwide one) are offered as places to post
    myCommunities()
      .then((list) => setCommunities(list.filter((x) => x.tier === "city" && x.key !== "country-ng")))
      .catch(() => {});
  }, []);

  // The server needs the guidelines acceptance recorded — done quietly in the background
  const ensureGuidelines = async () => {
    try { if (!(await hasAcceptedGuidelines())) await acceptGuidelines(); } catch {}
  };
  useEffect(() => { if (!editing) ensureGuidelines(); }, []);

  const dirty = useMemo(() => !!(text.trim() || attachments.some((a) => a.local)), [text, attachments]);

  const confirmLeave = () => {
    if (!dirty || posting || editing) { navigation.goBack(); return true; }
    Alert.alert("Discard post?", "What you've written will be lost.", [
      { text: "Keep writing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.goBack() },
    ]);
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", confirmLeave);
    return () => sub.remove();
  }, [dirty, posting]);

  // ---------- media ----------
  const hasVideo = attachments.some((a) => a.type === "video");
  const imageCount = attachments.filter((a) => a.type === "image").length;

  const pickImages = async () => {
    if (hasVideo) { Alert.alert("One video per post", "Remove the video to add photos instead."); return; }
    const remaining = MAX_IMAGES - imageCount;
    if (remaining <= 0) { Alert.alert(`Up to ${MAX_IMAGES} photos`, "Remove a photo to add another."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaTypes("images"), allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.7, exif: false,
    } as any);
    if (res.canceled || !res.assets?.length) return;
    const ok = res.assets.filter((a: any) => !(a.fileSize && a.fileSize > MAX_FILE_MB * 1024 * 1024)).slice(0, remaining);
    if (ok.length < res.assets.length) Alert.alert("Photo too large", `Photos must be under ${MAX_FILE_MB} MB.`);
    setAttachments((prev) => [
      ...prev,
      ...ok.map((a: any, i: number) => ({ local: { ...a, type: "image" }, type: "image" as const, uri: a.uri, key: `l${Date.now()}${i}` })),
    ]);
  };

  const pickVideo = async () => {
    if (attachments.length) { Alert.alert("Video posts", "A post can have one video on its own. Remove the photos first."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaTypes("videos"), allowsEditing: true, videoMaxDuration: MAX_VIDEO_SECONDS, quality: 0.7,
    } as any);
    if (res.canceled || !res.assets?.length) return;
    const a: any = res.assets[0];
    const seconds = a.duration ? (a.duration > 1000 ? a.duration / 1000 : a.duration) : 0;
    if (seconds > MAX_VIDEO_SECONDS + 1) { Alert.alert("Video too long", `Videos can be up to ${MAX_VIDEO_SECONDS} seconds.`); return; }
    if (a.fileSize && a.fileSize > MAX_FILE_MB * 1024 * 1024) { Alert.alert("Video too large", `Videos must be under ${MAX_FILE_MB} MB.`); return; }
    setAttachments([{ local: { ...a, type: "video" }, type: "video", uri: a.uri, key: `v${Date.now()}` }]);
  };

  const removeAttachment = (key: string) => setAttachments((prev) => prev.filter((a) => a.key !== key));

  // ---------- submit ----------
  const valid = text.trim().length >= 2 || attachments.length > 0;

  const submit = async () => {
    if (!valid) return;
    if (looksAbusive(text)) {
      Alert.alert("Please edit your post", "It contains words that aren't allowed on Strompulse.");
      return;
    }
    setPosting(true);
    try {
      const media: PostMedia[] = [];
      const toUpload = attachments.filter((a) => a.local);
      let n = 0;
      for (const a of attachments) {
        if (a.saved) { media.push(a.saved); continue; }
        n += 1;
        setProgress(toUpload.length > 1 ? `Uploading ${n} of ${toUpload.length}…` : a.type === "video" ? "Uploading video…" : "Uploading photo…");
        media.push(await uploadMedia(a.local!));
      }
      setProgress(editing ? "Saving…" : "Posting…");
      const { title, body } = splitPostText(text, media.length > 0);
      if (editing) {
        const kept = new Set(media.map((m) => m.path).filter(Boolean));
        const removed = editing.media.map((m) => m.path).filter((p): p is string => !!p && !kept.has(p));
        await editPost(editing.id, { category, tag: editing.tag, title, body, media, commentsEnabled }, removed);
        navigation.goBack();
      } else {
        await ensureGuidelines();
        const communityId = target === NIGERIA ? await ensureNigeriaCommunity() : target;
        const id = await createPost({ communityId, category, tag: "update", title, body, media, commentsEnabled });
        navigation.replace("PostDetailScreen", { postId: id, justPosted: true });
      }
    } catch (e: any) {
      Alert.alert(editing ? "Couldn't save" : "Couldn't post", communityErrorMessage(e));
    } finally {
      setPosting(false);
      setProgress("");
    }
  };

  const label = (s: string) => <TText fontFamily="Chirp-Bold" fontSize={11} color={c.sub} letterSpacing={1.2} marginTop={22} marginBottom={8} marginLeft={2}>{s}</TText>;
  const box = { backgroundColor: c.cardBg, borderWidth: 1, borderColor: c.divider, borderRadius: 20 } as const;

  const Chip = ({ on, label, icon, color, onPress }: { on: boolean; label: string; icon?: string; color?: string; onPress: () => void }) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
      <XStack height={34} paddingHorizontal={12} borderRadius={17} alignItems="center" gap={6} overflow="hidden"
        borderWidth={on ? 0 : 1} borderColor={c.divider} backgroundColor={on ? GREEN : c.cardBg}>
        {on && <GradientFill radius={17} />}
        {!!icon && <Feather name={icon as any} size={13} color={on ? "#FFF" : color || c.sub} />}
        <TText fontFamily="Chirp-Bold" fontSize={12.5} color={on ? "#FFF" : c.text}>{label}</TText>
      </XStack>
    </TouchableOpacity>
  );

  // Topics in rows of three, in a fixed order
  const topicRows = Array.from({ length: Math.ceil(CATEGORIES.length / 3) }, (_, i) => CATEGORIES.slice(i * 3, i * 3 + 3));
  const targetCity = communities.find((m) => m.id === target)?.name || (editing?.community_tier === "city" ? editing.community_name : null);
  const audience = targetCity ? `Posting in ${targetCity}` : "Posting to everyone";

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        {/* Header */}
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10} borderBottomWidth={1} borderColor={c.divider}>
          <TouchableOpacity onPress={confirmLeave} style={{ padding: 6 }}><Feather name="x" size={23} color={c.text} /></TouchableOpacity>
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={17} color={c.text} marginLeft={10}>{editing ? "Edit post" : "New post"}</TText>
          <TouchableOpacity onPress={submit} disabled={!valid || posting}>
            <XStack backgroundColor={valid ? GREEN : c.divider} borderRadius={20} paddingHorizontal={20} paddingVertical={9} minWidth={78} justifyContent="center" overflow="hidden">
              {valid && <GradientFill radius={20} />}
              {posting ? <ActivityIndicator size="small" color="#FFF" /> : <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">{editing ? "Save" : "Post"}</TText>}
            </XStack>
          </TouchableOpacity>
        </XStack>
        {!!progress && (
          <XStack backgroundColor={c.greenSoft} paddingVertical={7} justifyContent="center" alignItems="center" gap={8}>
            <ActivityIndicator size="small" color={GREEN} />
            <TText fontFamily="Chirp-Bold" fontSize={12} color={GREEN}>{progress}</TText>
          </XStack>
        )}

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
            {/* Me + what's on my mind */}
            <YStack {...box} borderWidth={1.5} borderColor={focused ? GREEN : c.divider} overflow="hidden">
              <XStack gap={10} alignItems="center" paddingHorizontal={14} paddingTop={14} paddingBottom={10}>
                <Avatar name={me.name} userId={me.id || undefined} size={40} />
                <YStack flex={1}>
                  <TText fontFamily="Chirp-Bold" fontSize={15} color={c.text} numberOfLines={1}>{me.name}</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub}>{audience}</TText>
                </YStack>
              </XStack>
                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={setText}
                  autoFocus={!editing}
                  maxLength={5000}
                  multiline
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  placeholder="What's on your mind?"
                  placeholderTextColor={c.sub}
                  style={{ minHeight: 130, marginHorizontal: 14, marginBottom: 12, fontFamily: "Chirp-Regular", fontSize: 16.5, lineHeight: 23, color: c.text, textAlignVertical: "top", padding: 0 }}
                />

            {/* Photos / video */}
            {attachments.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingBottom: 12 }}>
                {attachments.map((a) => (
                  <YStack key={a.key} width={120} height={150} borderRadius={14} overflow="hidden" backgroundColor={a.type === "video" ? "#0E110F" : c.soft}>
                    {a.type === "image" ? (
                      <Image source={{ uri: a.uri }} style={{ width: 120, height: 150 }} />
                    ) : (
                      <YStack flex={1} justifyContent="center" alignItems="center"><Feather name="video" size={26} color="#FFF" /></YStack>
                    )}
                    <TouchableOpacity onPress={() => removeAttachment(a.key)} style={{ position: "absolute", top: 6, right: 6 }} disabled={posting}>
                      <YStack width={24} height={24} borderRadius={12} backgroundColor="rgba(0,0,0,0.6)" justifyContent="center" alignItems="center">
                        <Feather name="x" size={14} color="#FFF" />
                      </YStack>
                    </TouchableOpacity>
                  </YStack>
                ))}
              </ScrollView>
            )}

            {/* Add photo / video */}
            <XStack gap={20} paddingHorizontal={14} height={50} alignItems="center" borderTopWidth={1} borderColor={c.divider}>
              <TouchableOpacity onPress={pickImages} disabled={posting || hasVideo} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Feather name="image" size={21} color={hasVideo ? c.divider : GREEN} />
              </TouchableOpacity>
              <TouchableOpacity onPress={pickVideo} disabled={posting || attachments.length > 0} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Feather name="film" size={21} color={attachments.length ? c.divider : GREEN} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setCommentsEnabled((v) => !v)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <XStack alignItems="center" gap={5}>
                  <Feather name={commentsEnabled ? "message-circle" : "slash"} size={17} color={c.sub} />
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub}>{commentsEnabled ? "Comments on" : "Comments off"}</TText>
                </XStack>
              </TouchableOpacity>
              <YStack flex={1} />
              <TText fontFamily="Chirp-Medium" fontSize={11} color={text.length > 4800 ? "#EF4444" : c.sub}>{text.length}/5000</TText>
            </XStack>
            </YStack>

            {/* Topic (optional) */}
            {label("TOPIC")}
            <YStack {...box} padding={10} gap={8}>
              {topicRows.map((row, i) => (
                <XStack key={i} gap={8}>
                  {row.map((x) => {
                    const on = category === x.id;
                    return (
                      <TouchableOpacity key={x.id} style={{ flex: 1 }} activeOpacity={0.85} onPress={() => setCategory(x.id)} accessibilityState={{ selected: on }}>
                        <YStack height={62} borderRadius={14} alignItems="center" justifyContent="center" gap={5} overflow="hidden" borderWidth={1} borderColor={on ? GREEN : c.divider} backgroundColor={on ? GREEN : c.pageBg}>
                          {on && <GradientFill radius={13} />}
                          <Feather name={x.icon as any} size={17} color={on ? "#FFF" : x.color} />
                          <TText fontFamily="Chirp-Bold" fontSize={12} color={on ? "#FFF" : c.text} numberOfLines={1}>{x.label}</TText>
                        </YStack>
                      </TouchableOpacity>
                    );
                  })}
                </XStack>
              ))}
            </YStack>

            {/* Where */}
            {!editing && (
              <>
                {label("WHO CAN SEE IT")}
                <XStack {...box} padding={12} flexWrap="wrap" gap={8}>
                  <Chip on={target === NIGERIA} label="Everyone" icon="globe" onPress={() => setTarget(NIGERIA)} />
                  {communities.map((m) => (
                    <Chip key={m.id} on={target === m.id} label={m.name} icon="map-pin" onPress={() => setTarget(m.id!)} />
                  ))}
                </XStack>
                <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} marginTop={8}>
                  {target === NIGERIA ? "Shows in All posts for everyone on Strompulse." : "Shows in All posts, and in that community's posts."}
                </TText>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </YStack>
  );
};

export default CreatePostScreen;
