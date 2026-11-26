// src/screens/CreatePostScreen.tsx — write or edit a post (Electricity, Security or Safety only)
// Params: { communityId?: string } to create, or { editPost: Post } to edit
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, TouchableOpacity, TextInput, ActivityIndicator, Alert, ScrollView, Image, Switch,
  KeyboardAvoidingView, BackHandler,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "@react-navigation/native";
import {
  Community, Post, PostCategory, PostTag, PostMedia, PickedAsset, CATEGORIES, TAGS, myCommunities, createPost, editPost,
  uploadMedia, hasAcceptedGuidelines, looksAbusive, communityErrorMessage, MAX_IMAGES, MAX_VIDEO_SECONDS, MAX_FILE_MB,
} from "../utils/communities";
import { useCColors, GREEN, CommunityIcon } from "../components/community/ui";

type Attachment = { local?: PickedAsset; saved?: PostMedia; type: "image" | "video"; uri: string; key: string };

// Works on old and new expo-image-picker versions
const mediaTypes = (kind: "images" | "videos"): any =>
  (ImagePicker as any).MediaType ? [kind] : kind === "images" ? ImagePicker.MediaTypeOptions.Images : ImagePicker.MediaTypeOptions.Videos;

const CreatePostScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const editing: Post | undefined = route.params?.editPost;

  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityId, setCommunityId] = useState<string | null>(editing?.community_id || route.params?.communityId || null);
  const [category, setCategory] = useState<PostCategory | null>(editing?.category || null);
  const [tag, setTag] = useState<PostTag>(editing?.tag || "update");
  const [title, setTitle] = useState(editing?.title || "");
  const [body, setBody] = useState(editing?.body || "");
  const [attachments, setAttachments] = useState<Attachment[]>(
    (editing?.media || []).map((m, i) => ({ saved: m, type: m.type, uri: m.url, key: `s${i}` }))
  );
  const [commentsEnabled, setCommentsEnabled] = useState(editing ? editing.comments_enabled : true);
  const [guidelinesOk, setGuidelinesOk] = useState<boolean | null>(editing ? true : null);
  const [loadingCommunities, setLoadingCommunities] = useState(!editing);
  const [posting, setPosting] = useState(false);
  const [progress, setProgress] = useState("");

  useEffect(() => {
    if (editing) return;
    myCommunities()
      .then((list) => {
        setCommunities(list);
        if (!communityId && list.length === 1) setCommunityId(list[0].id!);
      })
      .catch(() => {})
      .finally(() => setLoadingCommunities(false));
  }, []);

  // Re-check after coming back from the guidelines screen
  useFocusEffect(useCallback(() => {
    if (!editing) hasAcceptedGuidelines().then(setGuidelinesOk);
  }, []));

  const dirty = useMemo(() => {
    if (!editing) return !!(title.trim() || body.trim() || attachments.length);
    return (
      title !== editing.title || body !== (editing.body || "") || category !== editing.category || tag !== editing.tag ||
      commentsEnabled !== editing.comments_enabled || attachments.length !== editing.media.length || attachments.some((a) => !!a.local)
    );
  }, [title, body, category, tag, commentsEnabled, attachments]);

  const confirmLeave = () => {
    if (!dirty || posting) { navigation.goBack(); return true; }
    Alert.alert(editing ? "Discard changes?" : "Discard post?", "What you've written will be lost.", [
      { text: "Keep editing", style: "cancel" },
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
    if (remaining <= 0) { Alert.alert("Up to 4 photos", "Remove a photo to add another."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaTypes("images"), allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.7, exif: false,
    } as any);
    if (res.canceled || !res.assets?.length) return;
    const tooBig = res.assets.filter((a: any) => a.fileSize && a.fileSize > MAX_FILE_MB * 1024 * 1024);
    const ok = res.assets.filter((a: any) => !(a.fileSize && a.fileSize > MAX_FILE_MB * 1024 * 1024)).slice(0, remaining);
    if (tooBig.length) Alert.alert("Photo too large", `Photos must be under ${MAX_FILE_MB} MB.`);
    setAttachments((prev) => [
      ...prev,
      ...ok.map((a: any, i: number) => ({ local: { ...a, type: "image" }, type: "image" as const, uri: a.uri, key: `l${Date.now()}${i}` })),
    ]);
  };

  const pickVideo = async () => {
    if (attachments.length) { Alert.alert("Video posts", "A post can have one video on its own. Remove the photos first."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaTypes("videos"), allowsEditing: true, videoMaxDuration: MAX_VIDEO_SECONDS, quality: 0.7,
      videoQuality: (ImagePicker as any).UIImagePickerControllerQualityType?.Medium,
    } as any);
    if (res.canceled || !res.assets?.length) return;
    const a: any = res.assets[0];
    const seconds = a.duration ? (a.duration > 1000 ? a.duration / 1000 : a.duration) : 0;
    if (seconds > MAX_VIDEO_SECONDS + 1) { Alert.alert("Video too long", `Videos can be up to ${MAX_VIDEO_SECONDS} seconds. Trim it and try again.`); return; }
    if (a.fileSize && a.fileSize > MAX_FILE_MB * 1024 * 1024) { Alert.alert("Video too large", `Videos must be under ${MAX_FILE_MB} MB. Try a shorter clip.`); return; }
    setAttachments([{ local: { ...a, type: "video" }, type: "video", uri: a.uri, key: `v${Date.now()}` }]);
  };

  const removeAttachment = (key: string) => setAttachments((prev) => prev.filter((a) => a.key !== key));

  // ---------- submit ----------
  const valid = !!communityId && !!category && title.trim().length >= 3 && guidelinesOk !== false;

  const submit = async () => {
    if (!communityId) { Alert.alert("Choose a community", "Pick where to post."); return; }
    if (!category) { Alert.alert("Choose a topic", "Is this about Electricity, Security or Safety?"); return; }
    if (title.trim().length < 3) { Alert.alert("Add a title", "Give your post a short title."); return; }
    if (looksAbusive(`${title} ${body}`)) {
      Alert.alert("Please edit your post", "It contains words that aren't allowed in StromPulse communities.");
      return;
    }
    if (!editing && !guidelinesOk) { navigation.navigate("StromerGuidelinesScreen", { requireAccept: true }); return; }
    if (tag === "alert" && !editing) {
      const go = await new Promise<boolean>((resolve) =>
        Alert.alert("Send as ⚠️ Alert?", "Every member of this community gets a push notification. Only use Alerts for urgent, real situations.", [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: "Send alert", style: "destructive", onPress: () => resolve(true) },
        ])
      );
      if (!go) return;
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
      if (editing) {
        const kept = new Set(media.map((m) => m.path).filter(Boolean));
        const removed = editing.media.map((m) => m.path).filter((p): p is string => !!p && !kept.has(p));
        await editPost(editing.id, { category, tag, title, body, media, commentsEnabled }, removed);
        navigation.goBack();
      } else {
        const id = await createPost({ communityId, category, tag, title, body, media, commentsEnabled });
        navigation.replace("PostDetailScreen", { postId: id, justPosted: true });
      }
    } catch (e: any) {
      if (/guidelines_required/.test(String(e?.message))) {
        setGuidelinesOk(false);
        navigation.navigate("StromerGuidelinesScreen", { requireAccept: true });
      } else {
        Alert.alert(editing ? "Couldn't save" : "Couldn't post", communityErrorMessage(e));
      }
    } finally {
      setPosting(false);
      setProgress("");
    }
  };

  const selectedCommunity = communities.find((x) => x.id === communityId);

  const Label = ({ children, right }: { children: string; right?: string }) => (
    <XStack justifyContent="space-between" alignItems="center" marginBottom={8} marginTop={18} marginHorizontal={4}>
      <TText fontFamily="Chirp-Bold" fontSize={11} color={c.sub} letterSpacing={1.4}>{children}</TText>
      {right ? <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>{right}</TText> : null}
    </XStack>
  );

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        {/* Header */}
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10} borderBottomWidth={1} borderColor={c.divider}>
          <TouchableOpacity onPress={confirmLeave} style={{ padding: 6 }}><Feather name="x" size={23} color={c.text} /></TouchableOpacity>
          <TText flex={1} fontFamily="Chirp-Heavy" fontSize={17} color={c.text} marginLeft={10}>{editing ? "Edit post" : "Create post"}</TText>
          <TouchableOpacity onPress={submit} disabled={!valid || posting}>
            <XStack backgroundColor={valid ? GREEN : c.divider} borderRadius={20} paddingHorizontal={18} paddingVertical={9} minWidth={78} justifyContent="center">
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
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            {/* Guidelines gate */}
            {!editing && guidelinesOk === false && (
              <TouchableOpacity onPress={() => navigation.navigate("StromerGuidelinesScreen", { requireAccept: true })} style={{ marginTop: 14 }}>
                <XStack backgroundColor={c.isDarkMode ? "rgba(245,158,11,0.12)" : "#FEF3C7"} borderRadius={16} padding={14} alignItems="center" gap={12}>
                  <Feather name="book-open" size={18} color="#B45309" />
                  <YStack flex={1}>
                    <TText fontFamily="Chirp-Heavy" fontSize={13} color={c.isDarkMode ? "#FBBF24" : "#92400E"}>Read the STROMER guidelines first</TText>
                    <TText fontFamily="Chirp-Medium" fontSize={12} color={c.isDarkMode ? "#FCD34D" : "#92400E"}>Posts must be about electricity, security or safety — no unrelated or abusive content.</TText>
                  </YStack>
                  <Feather name="chevron-right" size={18} color="#B45309" />
                </XStack>
              </TouchableOpacity>
            )}

            {/* Community */}
            <Label>POST IN</Label>
            {editing ? (
              <XStack alignItems="center" gap={10} backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider} padding={12}>
                <CommunityIcon tier={editing.community_tier} size={32} />
                <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>{editing.community_name}</TText>
              </XStack>
            ) : loadingCommunities ? (
              <ActivityIndicator color={GREEN} />
            ) : communities.length === 0 ? (
              <TouchableOpacity onPress={() => navigation.navigate("CommunitySearchScreen")}>
                <XStack backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider} padding={14} alignItems="center" gap={10}>
                  <Feather name="users" size={16} color={GREEN} />
                  <TText flex={1} fontFamily="Chirp-Bold" fontSize={13} color={c.text}>Join a community first to post</TText>
                  <Feather name="chevron-right" size={16} color={c.sub} />
                </XStack>
              </TouchableOpacity>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {communities.map((m) => {
                  const on = m.id === communityId;
                  return (
                    <TouchableOpacity key={m.id} onPress={() => setCommunityId(m.id!)}>
                      <XStack alignItems="center" gap={8} backgroundColor={on ? GREEN : c.cardBg} borderWidth={1} borderColor={on ? GREEN : c.divider} borderRadius={20} paddingLeft={6} paddingRight={14} paddingVertical={6}>
                        <YStack width={26} height={26} borderRadius={13} backgroundColor={on ? "rgba(255,255,255,0.25)" : c.greenSoft} justifyContent="center" alignItems="center">
                          <Feather name="users" size={12} color={on ? "#FFF" : GREEN} />
                        </YStack>
                        <TText fontFamily="Chirp-Bold" fontSize={13} color={on ? "#FFF" : c.text}>{m.name}</TText>
                      </XStack>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {/* Topic */}
            <Label>TOPIC</Label>
            <XStack gap={8}>
              {CATEGORIES.map((x) => {
                const on = category === x.id;
                return (
                  <TouchableOpacity key={x.id} style={{ flex: 1 }} onPress={() => setCategory(x.id)}>
                    <YStack alignItems="center" paddingVertical={12} borderRadius={16} borderWidth={1.5}
                      borderColor={on ? x.color : c.divider} backgroundColor={on ? (c.isDarkMode ? x.bgDark : x.bgLight) : c.cardBg}>
                      <Feather name={x.icon as any} size={18} color={x.color} />
                      <TText fontFamily="Chirp-Bold" fontSize={12} color={on ? x.color : c.text} marginTop={4}>{x.label}</TText>
                    </YStack>
                  </TouchableOpacity>
                );
              })}
            </XStack>

            {/* Type */}
            <Label>TYPE</Label>
            <XStack flexWrap="wrap" gap={8}>
              {TAGS.map((t) => {
                const on = tag === t.id;
                const alert = t.id === "alert";
                const tint = alert ? "#EF4444" : GREEN;
                return (
                  <TouchableOpacity key={t.id} onPress={() => setTag(t.id)}>
                    <XStack alignItems="center" gap={6} paddingHorizontal={12} paddingVertical={8} borderRadius={14} borderWidth={1}
                      borderColor={on ? tint : c.divider} backgroundColor={on ? tint : c.cardBg}>
                      <Feather name={t.icon as any} size={13} color={on ? "#FFF" : tint} />
                      <TText fontFamily="Chirp-Bold" fontSize={12} color={on ? "#FFF" : c.text}>{t.label}</TText>
                    </XStack>
                  </TouchableOpacity>
                );
              })}
            </XStack>
            <TText fontFamily="Chirp-Medium" fontSize={11} color={tag === "alert" ? "#EF4444" : c.sub} marginTop={6} marginLeft={4}>{TAGS.find((t) => t.id === tag)!.hint}</TText>

            {/* Text */}
            <Label right={`${title.length}/150`}>TITLE</Label>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={150}
              placeholder={category === "security" ? "e.g. Increased patrol on Arowolo Street" : category === "safety" ? "e.g. Open manhole near the junction" : "e.g. No light in Bodija since 6pm?"}
              placeholderTextColor={c.sub}
              style={{ backgroundColor: c.cardBg, borderWidth: 1, borderColor: c.divider, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontFamily: "Chirp-Bold", fontSize: 15, color: c.text }}
            />
            <Label right={`${body.length}/5000`}>DETAILS (OPTIONAL)</Label>
            <TextInput
              value={body}
              onChangeText={setBody}
              maxLength={5000}
              multiline
              placeholder="What happened, where and when? Stick to facts that help your neighbours."
              placeholderTextColor={c.sub}
              style={{ minHeight: 130, backgroundColor: c.cardBg, borderWidth: 1, borderColor: c.divider, borderRadius: 16, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 13, fontFamily: "Chirp-Regular", fontSize: 14.5, color: c.text, textAlignVertical: "top" }}
            />

            {/* Media */}
            <Label right={hasVideo ? "1 video" : `${imageCount}/${MAX_IMAGES} photos`}>PHOTOS & VIDEO</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {attachments.map((a) => (
                <YStack key={a.key} width={92} height={92} borderRadius={14} overflow="hidden" backgroundColor={a.type === "video" ? "#0B0F0D" : c.soft}>
                  {a.type === "image" ? (
                    <Image source={{ uri: a.uri }} style={{ width: 92, height: 92 }} />
                  ) : (
                    <YStack flex={1} justifyContent="center" alignItems="center"><Feather name="video" size={24} color="#FFF" /></YStack>
                  )}
                  <TouchableOpacity onPress={() => removeAttachment(a.key)} style={{ position: "absolute", top: 5, right: 5 }} disabled={posting}>
                    <YStack width={24} height={24} borderRadius={12} backgroundColor="rgba(0,0,0,0.6)" justifyContent="center" alignItems="center">
                      <Feather name="x" size={14} color="#FFF" />
                    </YStack>
                  </TouchableOpacity>
                </YStack>
              ))}
              {!hasVideo && imageCount < MAX_IMAGES && (
                <TouchableOpacity onPress={pickImages} disabled={posting}>
                  <YStack width={92} height={92} borderRadius={14} borderWidth={1.5} borderStyle="dashed" borderColor={GREEN} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
                    <Feather name="image" size={22} color={GREEN} />
                    <TText fontFamily="Chirp-Bold" fontSize={11} color={GREEN} marginTop={4}>Photos</TText>
                  </YStack>
                </TouchableOpacity>
              )}
              {attachments.length === 0 && (
                <TouchableOpacity onPress={pickVideo} disabled={posting}>
                  <YStack width={92} height={92} borderRadius={14} borderWidth={1.5} borderStyle="dashed" borderColor={GREEN} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
                    <Feather name="film" size={22} color={GREEN} />
                    <TText fontFamily="Chirp-Bold" fontSize={11} color={GREEN} marginTop={4}>Video</TText>
                  </YStack>
                </TouchableOpacity>
              )}
            </ScrollView>
            <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} marginTop={6} marginLeft={4}>
              Up to {MAX_IMAGES} photos, or one video up to {MAX_VIDEO_SECONDS} seconds ({MAX_FILE_MB} MB max).
            </TText>

            {/* Options */}
            <Label>OPTIONS</Label>
            <YStack backgroundColor={c.cardBg} borderRadius={16} borderWidth={1} borderColor={c.divider}>
              <XStack alignItems="center" padding={14} gap={12}>
                <Feather name="message-circle" size={17} color={c.sub} />
                <YStack flex={1}>
                  <TText fontFamily="Chirp-Bold" fontSize={14} color={c.text}>Allow comments</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>You can change this later from the post menu</TText>
                </YStack>
                <Switch value={commentsEnabled} onValueChange={setCommentsEnabled} trackColor={{ false: c.divider, true: GREEN }} thumbColor="#FFF" />
              </XStack>
            </YStack>

            <TouchableOpacity onPress={() => navigation.navigate("StromerGuidelinesScreen")} style={{ marginTop: 16 }}>
              <XStack alignItems="center" justifyContent="center" gap={6}>
                <Feather name="shield" size={13} color={GREEN} />
                <TText fontFamily="Chirp-Bold" fontSize={12} color={GREEN}>STROMER posting guidelines</TText>
              </XStack>
            </TouchableOpacity>
            {selectedCommunity && !editing && (
              <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} textAlign="center" marginTop={8}>
                Visible to everyone on StromPulse. Members of {selectedCommunity.name} see it in their Joined feed.
              </TText>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </YStack>
  );
};

export default CreatePostScreen;
