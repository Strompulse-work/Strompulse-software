// src/screens/MomentViewerScreen.tsx — watch Stromoments full screen, like WhatsApp status.
// Tap right = next, tap left = back, hold = pause, swipe down = close. Pictures show 5 s, videos play to the end (≤ 20 s).
// On my own: who viewed it and delete. On others: reply (goes to our chat).
// Params: { groups: MomentGroup[], start: number }
import React, { useEffect, useRef, useState } from "react";
import {
  View, Image, Pressable, TouchableOpacity, Animated, Easing, StatusBar, TextInput, Keyboard,
  ActivityIndicator, Alert, Modal, FlatList, PanResponder, Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVideoPlayer, VideoView } from "expo-video";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { Avatar } from "../components/community/ui";
import { timeAgo } from "../utils/communities";
import { useKeyboardHeight } from "../utils/useKeyboardHeight";
import { openDirectChat, sendTextMessage } from "../utils/chat";
import {
  Moment, MomentGroup, MOMENT_PHOTO_SECONDS, MOMENT_MAX_SECONDS, markMomentSeen, deleteMoment, loadMomentViewers, MomentViewer, momentErrorMessage,
  momentFontFamily, textMomentSeconds, hideMomentsFrom,
} from "../utils/moments";


const MomentVideo = ({ m, paused, onProgress, onEnd, onReady }: { m: Moment; paused: boolean; onProgress: (p: number) => void; onEnd: () => void; onReady: () => void }) => {
  const player = useVideoPlayer(m.media_url, (p) => { p.loop = false; p.timeUpdateEventInterval = 0.1; });
  useEffect(() => {
    const a = player.addListener("statusChange", ({ status }: any) => { if (status === "readyToPlay") onReady(); });
    const b = player.addListener("timeUpdate", ({ currentTime }: any) => {
      const d = Math.min(player.duration || m.duration || MOMENT_MAX_SECONDS, MOMENT_MAX_SECONDS);
      if (d > 0) onProgress(Math.min(1, currentTime / d));
      if (currentTime >= MOMENT_MAX_SECONDS) onEnd();
    });
    const c = player.addListener("playToEnd", onEnd);
    return () => { a.remove(); b.remove(); c.remove(); };
  }, [player]);
  useEffect(() => { try { if (paused) player.pause(); else player.play(); } catch {} }, [paused, player]);
  return <VideoView player={player} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} contentFit="contain" nativeControls={false} />;
};

/** A text moment: the words, big and centred, on its colour. */
const TextMoment = ({ m, onReady, topInset, bottomInset }: { m: Moment; onReady: () => void; topInset: number; bottomInset: number }) => {
  useEffect(() => { onReady(); }, []);
  const len = (m.caption || "").length;
  const size = len < 40 ? 34 : len < 90 ? 28 : len < 160 ? 23 : 19;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: m.bg_color || GREEN, justifyContent: "center", alignItems: "center", paddingHorizontal: 28, paddingTop: topInset + 70, paddingBottom: bottomInset + 110 }}>
      <TText fontFamily={momentFontFamily(m.font)} fontSize={size} lineHeight={size * 1.3} color="#FFFFFF" textAlign="center">{m.caption}</TText>
    </View>
  );
};

const MomentViewerScreen = ({ navigation, route }: any) => {
  useFreshFonts();
  const insets = useSafeAreaInsets();
  const [groups, setGroups] = useState<MomentGroup[]>(route.params?.groups || []);
  const [gi, setGi] = useState<number>(route.params?.start || 0);
  const group = groups[gi];
  // Start at the first moment I haven't seen yet
  const firstUnseen = (g?: MomentGroup) => Math.max(0, g ? g.moments.findIndex((m) => !m.seen_by_me) : 0);
  const [mi, setMi] = useState<number>(firstUnseen(group));
  const m = group?.moments[mi];

  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [ready, setReady] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [viewers, setViewers] = useState<MomentViewer[] | null>(null);
  const kb = useKeyboardHeight();
  const progress = useRef(new Animated.Value(0)).current;
  const timer = useRef<Animated.CompositeAnimation | null>(null);
  const paused = held || typing || !!viewers || !ready;

  const close = () => navigation.goBack();
  const next = () => {
    if (!group) return close();
    if (mi < group.moments.length - 1) { setMi(mi + 1); return; }
    if (gi < groups.length - 1) { const g = groups[gi + 1]; setGi(gi + 1); setMi(firstUnseen(g)); return; }
    close();
  };
  const prev = () => {
    if (mi > 0) { setMi(mi - 1); return; }
    if (gi > 0) { const g = groups[gi - 1]; setGi(gi - 1); setMi(g.moments.length - 1); return; }
    progress.setValue(0); setReady(false); setTimeout(() => setReady(true), 0);
  };

  // New moment on screen
  useEffect(() => {
    if (!m) { close(); return; }
    progress.setValue(0);
    setReady(false);
    if (!group.mine) markMomentSeen(m);
  }, [m?.id]);

  // Pictures (5 s) and text moments (5–10 s): run the bar (paused while held / typing)
  useEffect(() => {
    if (!m || m.media_type === "video") return;
    timer.current?.stop();
    if (paused) return;
    const left = 1 - (progress as any)._value;
    const secs = m.media_type === "text" ? textMomentSeconds(m.caption) : MOMENT_PHOTO_SECONDS;
    timer.current = Animated.timing(progress, { toValue: 1, duration: Math.max(50, left * secs * 1000), easing: Easing.linear, useNativeDriver: false });
    timer.current.start(({ finished }) => { if (finished) next(); });
    return () => timer.current?.stop();
  }, [m?.id, paused]);

  // Swipe down closes
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
    onPanResponderRelease: (_, g) => { if (g.dy > 90) navigation.goBack(); },
  })).current;

  if (!group || !m) return <View style={{ flex: 1, backgroundColor: "#000" }} />;

  const sendReply = async () => {
    const text = reply.trim();
    if (!text) return;
    setSending(true);
    try {
      const conv = await openDirectChat(group.user_id);
      await sendTextMessage(conv, `↩️ Replied to your Stromoment: ${text}`);
      setReply(""); Keyboard.dismiss(); setTyping(false);
      Alert.alert("Sent", `Your reply went to your chat with ${group.name.split(" ")[0]}.`);
    } catch {
      Alert.alert("Couldn't send", "Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const showViewers = async () => {
    setViewers([]);
    try { setViewers(await loadMomentViewers(m.id)); } catch { setViewers([]); }
  };
  // Someone else's moments: hide them (kept on this phone, can be undone from the Stromoments row)
  const hidePerson = () => {
    setHeld(true);
    Alert.alert(`Hide ${group.name.split(" ")[0]}'s Stromoments?`, "You won't see their moments any more. You can show them again from the Stromoments row in Chats.", [
      { text: "Cancel", style: "cancel", onPress: () => setHeld(false) },
      { text: "Hide", style: "destructive", onPress: async () => {
        await hideMomentsFrom(group.user_id, group.name);
        const rest = groups.filter((_, i) => i !== gi);
        if (!rest.length || gi >= rest.length) { close(); return; }
        setGroups(rest); setMi(firstUnseen(rest[gi])); setHeld(false);
      } },
    ]);
  };

  const remove = () => {
    setHeld(true);
    Alert.alert("Delete this moment?", "It will be removed for everyone.", [
      { text: "Cancel", style: "cancel", onPress: () => setHeld(false) },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          await deleteMoment(m);
          const left = group.moments.filter((x) => x.id !== m.id);
          if (!left.length) { close(); return; }
          setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, moments: left } : g)));
          setMi(Math.min(mi, left.length - 1));
        } catch (e) { Alert.alert("Couldn't delete", momentErrorMessage(e)); }
        setHeld(false);
      } },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }} {...pan.panHandlers}>
      <StatusBar barStyle="light-content" />
      {/* The picture or video */}
      {m.media_type === "text" ? (
        <TextMoment key={m.id} m={m} onReady={() => setReady(true)} topInset={insets.top} bottomInset={insets.bottom} />
      ) : m.media_type === "image" ? (
        <Image key={m.id} source={{ uri: m.media_url }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="contain" onLoadEnd={() => setReady(true)} />
      ) : (
        <MomentVideo key={m.id} m={m} paused={paused} onProgress={(p) => progress.setValue(p)} onEnd={next} onReady={() => setReady(true)} />
      )}
      {!ready && <ActivityIndicator color="#FFF" style={{ position: "absolute", top: "50%", alignSelf: "center" }} />}

      {/* Tap left / right, hold to pause */}
      <XStack position="absolute" top={0} left={0} right={0} bottom={0}>
        <Pressable style={{ flex: 1 }} onPress={prev} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} delayLongPress={200} />
        <Pressable style={{ flex: 2 }} onPress={next} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} delayLongPress={200} />
      </XStack>

      {/* Top: progress bars, who, when, close */}
      <YStack position="absolute" top={insets.top + 6} left={10} right={10} opacity={held ? 0 : 1}>
        <XStack gap={4}>
          {group.moments.map((x, i) => (
            <View key={x.id} style={{ flex: 1, height: 2.5, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)", overflow: "hidden" }}>
              {i < mi ? <View style={{ flex: 1, backgroundColor: "#FFF" }} /> : i === mi ? (
                <Animated.View style={{ height: "100%", backgroundColor: "#FFF", width: progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }} />
              ) : null}
            </View>
          ))}
        </XStack>
        <XStack alignItems="center" marginTop={10} gap={10}>
          <Avatar name={group.name} userId={group.user_id} size={38} />
          <YStack flex={1}>
            <TText fontFamily={F.b} fontSize={15} color="#FFF" numberOfLines={1}>{group.mine ? "My moment" : group.name}</TText>
            <TText fontFamily={F.m} fontSize={12} color="rgba(255,255,255,0.8)">{timeAgo(m.created_at)}</TText>
          </YStack>
          {!group.mine && (
            <TouchableOpacity onPress={hidePerson} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ padding: 4 }} accessibilityLabel="Hide this person's Stromoments">
              <Feather name="eye-off" size={21} color="#FFF" />
            </TouchableOpacity>
          )}
          {group.mine && (
            <TouchableOpacity onPress={remove} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ padding: 4 }}>
              <Feather name="trash-2" size={21} color="#FFF" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={close} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ padding: 4 }}>
            <Feather name="x" size={26} color="#FFF" />
          </TouchableOpacity>
        </XStack>
      </YStack>

      {/* Bottom: caption + views (mine) or reply (theirs) */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: kb }} pointerEvents="box-none">
        <YStack paddingHorizontal={14} paddingBottom={kb ? 10 : insets.bottom + 12} paddingTop={20} backgroundColor="rgba(0,0,0,0.35)" opacity={held ? 0 : 1}>
          {!!m.caption && m.media_type !== "text" && <TText fontFamily={F.r} fontSize={15} color="#FFF" textAlign="center" lineHeight={21} marginBottom={12}>{m.caption}</TText>}
          {group.mine ? (
            <TouchableOpacity onPress={showViewers} activeOpacity={0.8} style={{ alignSelf: "center" }}>
              <XStack alignItems="center" gap={6} paddingHorizontal={14} height={36} borderRadius={18} backgroundColor="rgba(255,255,255,0.15)">
                <Ionicons name="eye-outline" size={17} color="#FFF" />
                <TText fontFamily={F.b} fontSize={13.5} color="#FFF">{m.view_count} {m.view_count === 1 ? "view" : "views"}</TText>
              </XStack>
            </TouchableOpacity>
          ) : (
            <XStack alignItems="center" gap={8}>
              <TextInput
                value={reply}
                onChangeText={setReply}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                placeholder={`Reply to ${group.name.split(" ")[0]}…`}
                placeholderTextColor="rgba(255,255,255,0.7)"
                maxLength={500}
                style={{ flex: 1, height: 46, borderRadius: 23, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", paddingHorizontal: 16, fontFamily: F.r, fontSize: 14.5, color: "#FFF" }}
              />
              {(typing || !!reply.trim()) && (
                <TouchableOpacity onPress={sendReply} disabled={sending || !reply.trim()}>
                  <YStack width={46} height={46} borderRadius={23} backgroundColor={GREEN} justifyContent="center" alignItems="center">
                    {sending ? <ActivityIndicator color="#FFF" size="small" /> : <Ionicons name="send" size={19} color="#FFF" />}
                  </YStack>
                </TouchableOpacity>
              )}
            </XStack>
          )}
        </YStack>
      </View>

      {/* Who viewed my moment */}
      <Modal visible={!!viewers} transparent animationType="slide" onRequestClose={() => setViewers(null)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setViewers(null)} style={{ flex: 1 }} />
        <YStack height={Dimensions.get("window").height * 0.5} backgroundColor="#FFF" borderTopLeftRadius={22} borderTopRightRadius={22} paddingBottom={insets.bottom + 10}>
          <XStack alignItems="center" justifyContent="center" paddingVertical={14} borderBottomWidth={1} borderColor="#EEF1F0">
            <TText fontFamily={F.b} fontSize={15} color="#0B0F0D">Viewed by {viewers?.length || 0}</TText>
            <TouchableOpacity onPress={() => setViewers(null)} style={{ position: "absolute", right: 16 }}><Feather name="x" size={21} color="#0B0F0D" /></TouchableOpacity>
          </XStack>
          <FlatList
            data={viewers || []}
            keyExtractor={(v) => v.user_id}
            contentContainerStyle={{ padding: 16 }}
            ListEmptyComponent={<TText fontFamily={F.r} fontSize={13.5} color="#6B7570" textAlign="center" marginTop={24}>No views yet.</TText>}
            renderItem={({ item }) => (
              <XStack alignItems="center" gap={12} marginBottom={14}>
                <Avatar name={item.name} userId={item.user_id} size={40} />
                <YStack flex={1}>
                  <TText fontFamily={F.b} fontSize={14.5} color="#0B0F0D">{item.name}</TText>
                  <TText fontFamily={F.r} fontSize={12.5} color="#6B7570">{timeAgo(item.viewed_at)}</TText>
                </YStack>
              </XStack>
            )}
          />
        </YStack>
      </Modal>
    </View>
  );
};

export default MomentViewerScreen;
