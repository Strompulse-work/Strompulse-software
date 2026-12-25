// src/screens/ReelsScreen.tsx — STROMREELS, opened from the Information tab. Full screen, swipe up like TikTok.
//   News        Nigerian TV news videos with their own sound (Channels, TVC, Arise…) mixed with Strompulse's
//               news stories; a story without a video moves slowly with the Strompulse news music
//   Stromreels  videos people post about what is happening in Nigeria
// Everything can be liked, commented on, reposted and shared; reels can also be saved.
// Params: { tab?: "reels" | "news" (default reels), reelId?: string, collection?: { title: string; reels: Reel[]; index: number } }
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  RefreshControl, View, FlatList, TouchableOpacity, TouchableWithoutFeedback, Image, StatusBar, Animated, Easing, AppState,
  ActivityIndicator, Alert, Dimensions, ScrollView, ViewToken,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather, Ionicons } from "@expo/vector-icons";
import { F, useFreshFonts, GREEN } from "../theme/fresh";
import { Avatar } from "../components/community/ui";
import { usePostActions, askHideNews } from "../components/community/PostCard";
import SharePostSheet from "../components/community/SharePostSheet";
import ReelComments from "../components/reels/ReelComments";
import YouTubeReel, { YouTubeReelHandle } from "../components/reels/YouTubeReel";
import { categoryMeta, compactCount, timeAgo } from "../utils/communities";
import { loadNews, NewsItem, onNewsChanged, patchNewsList } from "../utils/news";
import {
  Reel, loadReels, onReelChanged, onReelPosted, toggleReelLike, toggleReelRepost, toggleReelSave, deleteReel, reelErrorMessage,
  loadReelCircle, subscribeToReelActivity,
} from "../utils/reels";
import { getMyUserId, messageUser } from "../utils/chat";
import { ExpoAudio, useLoopSound } from "../utils/audio";

type Tab = "news" | "reels";
const LOGO = require("../../assets/images/strompulselogo.png");
const NEWS_BED = require("../../assets/sounds/news_bed.wav");

// ---------------------------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------------------------
const RailButton = ({ icon, label, onPress, color = "#FFF", lib = "ion" }: { icon: any; label?: string; onPress: () => void; color?: string; lib?: "ion" | "feather" }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={{ alignItems: "center", marginTop: 16 }} hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}>
    <View style={{ shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
      {lib === "ion" ? <Ionicons name={icon} size={32} color={color} /> : <Feather name={icon} size={28} color={color} />}
    </View>
    {label !== undefined && <TText fontFamily={F.b} fontSize={12.5} color="#FFF" marginTop={3} style={{ textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4 }}>{label}</TText>}
  </TouchableOpacity>
);

const shadowText = { textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } as const;

/** Tap = pause / play, double tap = like with a big heart. */
const useTapLike = (onLike: () => void, onToggle: () => void) => {
  const heart = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      onLike();
      heart.setValue(0);
      Animated.sequence([
        Animated.spring(heart, { toValue: 1, useNativeDriver: true, friction: 4 }),
        Animated.timing(heart, { toValue: 0, duration: 250, delay: 350, useNativeDriver: true }),
      ]).start();
      return;
    }
    lastTap.current = now;
    setTimeout(() => { if (lastTap.current === now) onToggle(); }, 290);
  };
  const heartEl = (height: number) => (
    <Animated.View pointerEvents="none" style={{ position: "absolute", top: height / 2 - 60, alignSelf: "center", opacity: heart, transform: [{ scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.2] }) }] }}>
      <Ionicons name="heart" size={120} color="#FF2D55" />
    </Animated.View>
  );
  return { onTap, heartEl };
};

const PausedIcon = ({ height }: { height: number }) => (
  <View pointerEvents="none" style={{ position: "absolute", top: height / 2 - 40, alignSelf: "center", width: 80, height: 80, borderRadius: 40, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "center", alignItems: "center" }}>
    <Ionicons name="play" size={44} color="#FFF" style={{ marginLeft: 6 }} />
  </View>
);

// ---------------------------------------------------------------------------------------------
// A user's video
// ---------------------------------------------------------------------------------------------
const ReelVideo = ({ reel, playing, height }: { reel: Reel; playing: boolean; height: number }) => {
  const player = useVideoPlayer(reel.video_url, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
  });
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const a = player.addListener("statusChange", ({ status }: any) => { if (status === "readyToPlay") setReady(true); });
    const b = player.addListener("timeUpdate", ({ currentTime }: any) => {
      const d = player.duration || 0;
      if (d > 0) setProgress(Math.min(1, currentTime / d));
    });
    return () => { a.remove(); b.remove(); };
  }, [player]);
  useEffect(() => {
    try { if (playing) player.play(); else player.pause(); } catch {}
  }, [playing, player]);
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, height }}>
      <VideoView player={player} style={{ width: "100%", height }} contentFit="cover" nativeControls={false} />
      {!ready && !!reel.thumb_url && <Image source={{ uri: reel.thumb_url }} style={{ position: "absolute", width: "100%", height }} resizeMode="cover" />}
      {!ready && <ActivityIndicator color="#FFF" style={{ position: "absolute", top: height / 2 - 12, alignSelf: "center" }} />}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2.5, backgroundColor: "rgba(255,255,255,0.25)" }}>
        <View style={{ width: `${progress * 100}%`, height: "100%", backgroundColor: "#FFF" }} />
      </View>
    </View>
  );
};

const ReelPage = ({ reel, active, near, screenPaused, height, bottomInset, me, onLike, onComments, onRepost, onSave, onShare, onProfile, onMore, onMessage, onReposter }: {
  reel: Reel; active: boolean; near: boolean; screenPaused: boolean; height: number; bottomInset: number; me: string | null;
  onLike: () => void; onComments: () => void; onRepost: () => void; onSave: () => void; onShare: () => void; onProfile: () => void; onMore: () => void;
  onMessage: () => void; onReposter: () => void;
}) => {
  const [userPaused, setUserPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (!active) setUserPaused(false); }, [active]);
  const { onTap, heartEl } = useTapLike(() => { if (!reel.liked_by_me) onLike(); setUserPaused(false); }, () => setUserPaused((p) => !p));

  return (
    <View style={{ height, backgroundColor: "#000" }}>
      {near ? (
        <ReelVideo reel={reel} playing={active && !userPaused && !screenPaused} height={height} />
      ) : reel.thumb_url ? (
        <Image source={{ uri: reel.thumb_url }} style={{ position: "absolute", width: "100%", height }} resizeMode="cover" />
      ) : null}
      <TouchableWithoutFeedback onPress={onTap}>
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      </TouchableWithoutFeedback>
      {userPaused && active && <PausedIcon height={height} />}
      {heartEl(height)}

      <LinearGradient pointerEvents="none" colors={["transparent", "rgba(0,0,0,0.65)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: height * 0.42 }} />

      {/* Right rail */}
      <YStack position="absolute" right={10} bottom={bottomInset + 20} alignItems="center">
        <TouchableOpacity onPress={onProfile} activeOpacity={0.8}>
          <YStack borderWidth={2} borderColor="#FFF" borderRadius={26}><Avatar name={reel.author_name} userId={reel.user_id} size={48} /></YStack>
        </TouchableOpacity>
        <RailButton icon={reel.liked_by_me ? "heart" : "heart-outline"} color={reel.liked_by_me ? "#FF2D55" : "#FFF"} label={compactCount(reel.like_count)} onPress={onLike} />
        <RailButton icon="chatbubble-ellipses-outline" label={compactCount(reel.comment_count)} onPress={onComments} />
        <RailButton icon="repeat" lib="feather" color={reel.reposted_by_me ? "#3FE0AA" : "#FFF"} label={compactCount(reel.repost_count)} onPress={onRepost} />
        <RailButton icon={reel.saved_by_me ? "bookmark" : "bookmark-outline"} color={reel.saved_by_me ? "#FFC83D" : "#FFF"} label={reel.saved_by_me ? "Saved" : "Save"} onPress={onSave} />
        <RailButton icon="arrow-redo-outline" label={compactCount(reel.share_count)} onPress={onShare} />
        {reel.user_id === me && <RailButton icon="ellipsis-horizontal" onPress={onMore} />}
      </YStack>

      {/* Who posted it and what it is */}
      <YStack position="absolute" left={14} right={84} bottom={bottomInset + 22}>
        {!!reel.reposter_id && reel.reposter_id !== me && (
          <TouchableOpacity onPress={onReposter} activeOpacity={0.8} style={{ alignSelf: "flex-start", marginBottom: 8 }}>
            <XStack alignItems="center" gap={5} backgroundColor="rgba(0,0,0,0.35)" paddingHorizontal={9} paddingVertical={4} borderRadius={12}>
              <Feather name="repeat" size={12} color="#3FE0AA" />
              <TText fontFamily={F.b} fontSize={12} color="#FFF">{(reel.reposter_name || "Someone").split(" ")[0]} reposted</TText>
            </XStack>
          </TouchableOpacity>
        )}
        <XStack alignItems="center" gap={10}>
          <TouchableOpacity onPress={onProfile} activeOpacity={0.8} style={{ flexShrink: 1 }}>
            <TText fontFamily={F.b} fontSize={16.5} color="#FFF" numberOfLines={1} style={shadowText}>@{reel.author_name.replace(/\s+/g, "")}</TText>
          </TouchableOpacity>
          {!!reel.user_id && reel.user_id !== me && (
            <TouchableOpacity onPress={onMessage} activeOpacity={0.8} hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}>
              <XStack alignItems="center" gap={5} borderWidth={1.2} borderColor="rgba(255,255,255,0.85)" paddingHorizontal={10} height={28} borderRadius={14} backgroundColor="rgba(0,0,0,0.2)">
                <Feather name="message-circle" size={13} color="#FFF" />
                <TText fontFamily={F.b} fontSize={12.5} color="#FFF">Message</TText>
              </XStack>
            </TouchableOpacity>
          )}
        </XStack>
        <XStack alignItems="center" gap={6} marginTop={4} flexWrap="wrap">
          {!!reel.place && (
            <XStack alignItems="center" gap={4} backgroundColor="rgba(255,255,255,0.18)" paddingHorizontal={8} paddingVertical={3} borderRadius={10}>
              <Feather name="map-pin" size={11} color="#FFF" />
              <TText fontFamily={F.m} fontSize={11.5} color="#FFF">{reel.place}</TText>
            </XStack>
          )}
          {!!reel.topic && (
            <XStack backgroundColor="rgba(16,190,126,0.85)" paddingHorizontal={8} paddingVertical={3} borderRadius={10}>
              <TText fontFamily={F.b} fontSize={11} color="#FFF">#{reel.topic}</TText>
            </XStack>
          )}
          <TText fontFamily={F.m} fontSize={12} color="rgba(255,255,255,0.85)" style={shadowText}>{timeAgo(reel.created_at)}</TText>
        </XStack>
        {!!reel.caption && (
          <TouchableOpacity activeOpacity={0.9} onPress={() => setExpanded((e) => !e)}>
            <TText fontFamily={F.r} fontSize={14.5} color="#FFF" lineHeight={20} marginTop={8} numberOfLines={expanded ? 12 : 2} style={shadowText}>{reel.caption}</TText>
          </TouchableOpacity>
        )}
      </YStack>
    </View>
  );
};

// ---------------------------------------------------------------------------------------------
// News: a TV news video with its sound, or a Strompulse story as a slowly moving picture
// ---------------------------------------------------------------------------------------------
const newsParagraphs = (n: NewsItem) => {
  const parts = [n.summary, ...(n.body || "").split(/\n\s*\n/)].map((p) => (p || "").trim()).filter(Boolean);
  return parts.filter((p, i) => parts.indexOf(p) === i);
};

const NewsPage = ({ item, active, screenPaused, height, bottomInset, videoFailed, onVideoFail, onLike, onComments, onRepost, onShare, onOpen, onMoreChange }: {
  item: NewsItem; active: boolean; screenPaused: boolean; height: number; bottomInset: number;
  videoFailed: boolean; onVideoFail: () => void;
  onLike: () => void; onComments: () => void; onRepost: () => void; onShare: () => void; onOpen: () => void; onMoreChange: (open: boolean) => void;
}) => {
  const zoom = useRef(new Animated.Value(0)).current;
  const yt = useRef<YouTubeReelHandle>(null);
  const [more, setMore] = useState(false);
  const [paused, setPaused] = useState(false);
  const isVideo = !!item.video_id && !videoFailed;
  const image = item.image_url || item.images?.[0];
  const cat = categoryMeta(item.category);
  const paras = newsParagraphs(item);
  useEffect(() => { if (!active) { setMore(false); setPaused(false); } }, [active]);
  useEffect(() => { if (active) onMoreChange(more); }, [more, active]);
  useEffect(() => {
    if (isVideo || !active) { zoom.stopAnimation(); zoom.setValue(0); return; }
    // Slow zoom and drift, so the photo feels alive like a video
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(zoom, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(zoom, { toValue: 0, duration: 9000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [active, isVideo]);
  const { onTap, heartEl } = useTapLike(
    () => { if (!item.liked_by_me) onLike(); },
    () => { if (more) { setMore(false); return; } if (isVideo) yt.current?.toggle(); else onOpen(); },
  );

  return (
    <View style={{ height, backgroundColor: "#06140E", overflow: "hidden" }}>
      {isVideo && active ? (
        <YouTubeReel ref={yt} videoId={item.video_id!} thumb={item.image_url} playing={!screenPaused} height={height} onFail={onVideoFail} onPausedChange={setPaused} />
      ) : image ? (
        <Animated.Image
          source={{ uri: image }}
          resizeMode="cover"
          style={{
            position: "absolute", width: "100%", height,
            transform: [
              { scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1.05, 1.22] }) },
              { translateX: zoom.interpolate({ inputRange: [0, 1], outputRange: [-8, 10] }) },
            ],
          }}
        />
      ) : (
        <LinearGradient colors={["#0B3D2A", "#10BE7E"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", width: "100%", height }} />
      )}
      <TouchableWithoutFeedback onPress={onTap}>
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      </TouchableWithoutFeedback>
      {isVideo && paused && active && <PausedIcon height={height} />}
      {heartEl(height)}
      <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.35)", "transparent", isVideo ? "rgba(0,0,0,0.7)" : "rgba(0,0,0,0.88)"]} locations={[0, 0.3, isVideo ? 0.85 : 0.75]} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />

      <YStack position="absolute" right={10} bottom={bottomInset + 20} alignItems="center">
        <YStack width={50} height={50} borderRadius={25} backgroundColor="#FFF" borderWidth={2} borderColor="#FFF" justifyContent="center" alignItems="center">
          <Image source={LOGO} style={{ width: 38, height: 38, resizeMode: "contain" }} />
        </YStack>
        <RailButton icon={item.liked_by_me ? "heart" : "heart-outline"} color={item.liked_by_me ? "#FF2D55" : "#FFF"} label={compactCount(item.like_count)} onPress={onLike} />
        <RailButton icon="chatbubble-ellipses-outline" label={compactCount(item.comment_count)} onPress={onComments} />
        <RailButton icon="repeat" lib="feather" color={item.reposted_by_me ? "#3FE0AA" : "#FFF"} label={compactCount(item.repost_count)} onPress={onRepost} />
        <RailButton icon="arrow-redo-outline" label="Share" onPress={onShare} />
        <RailButton icon="eye-off-outline" label="Hide" onPress={() => askHideNews(item)} />
        <RailButton icon="ellipsis-horizontal" label="More" onPress={() => setMore((m) => !m)} />
      </YStack>

      {!more && (
        <YStack position="absolute" left={14} right={84} bottom={bottomInset + 22}>
          <XStack alignItems="center" gap={6} flexWrap="wrap">
            <XStack alignItems="center" gap={5} backgroundColor={GREEN} paddingHorizontal={9} paddingVertical={4} borderRadius={10}>
              <Ionicons name={isVideo ? "videocam" : "flash"} size={11} color="#FFF" />
              <TText fontFamily={F.b} fontSize={10.5} color="#FFF" letterSpacing={0.6}>{isVideo ? "VIDEO NEWS" : "STROMPULSE NEWS"}</TText>
            </XStack>
            <XStack backgroundColor="rgba(255,255,255,0.2)" paddingHorizontal={9} paddingVertical={4} borderRadius={10}>
              <TText fontFamily={F.b} fontSize={10.5} color="#FFF">{cat.label}</TText>
            </XStack>
            {!!item.emergency_kind && (
              <XStack backgroundColor="#C62828" paddingHorizontal={9} paddingVertical={4} borderRadius={10}>
                <TText fontFamily={F.b} fontSize={10.5} color="#FFF">EMERGENCY</TText>
              </XStack>
            )}
          </XStack>
          <TText fontFamily={F.b} fontSize={isVideo ? 17 : 22} color="#FFF" lineHeight={isVideo ? 23 : 28} marginTop={10} numberOfLines={isVideo ? 3 : 5} style={shadowText}>{item.title}</TText>
          {!!item.summary && !isVideo && <TText fontFamily={F.r} fontSize={14} color="rgba(255,255,255,0.9)" lineHeight={20} marginTop={8} numberOfLines={2} style={shadowText}>{item.summary}</TText>}
          <TouchableOpacity onPress={() => setMore(true)} activeOpacity={0.8} style={{ alignSelf: "flex-start" }} hitSlop={{ top: 8, bottom: 8, left: 4, right: 20 }}>
            <TText fontFamily={F.b} fontSize={13.5} color="#FFF" marginTop={6} style={shadowText}>… more</TText>
          </TouchableOpacity>
          <TText fontFamily={F.m} fontSize={12} color="rgba(255,255,255,0.75)" marginTop={6}>
            {[item.source_name, item.region && item.region !== "Nigeria" ? item.region : null, timeAgo(item.published_at)].filter(Boolean).join(" · ")}
          </TText>
          {!isVideo && (
            <TouchableOpacity onPress={onOpen} activeOpacity={0.85} style={{ alignSelf: "flex-start", marginTop: 12 }}>
              <XStack alignItems="center" gap={6} backgroundColor="rgba(255,255,255,0.95)" paddingHorizontal={14} height={36} borderRadius={18}>
                <TText fontFamily={F.b} fontSize={13} color="#0B0F0D">Read full story</TText>
                <Feather name="arrow-right" size={14} color="#0B0F0D" />
              </XStack>
            </TouchableOpacity>
          )}
        </YStack>
      )}

      {/* "More": the full details over the reel, which keeps playing behind */}
      {more && (
        <YStack position="absolute" left={0} right={72} bottom={0} maxHeight={height * 0.62} paddingBottom={bottomInset + 12}>
          <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.82)", "rgba(0,0,0,0.92)"]} locations={[0, 0.12, 1]} style={{ position: "absolute", left: 0, right: -72, top: -30, bottom: 0 }} />
          <ScrollView style={{ paddingHorizontal: 14 }} contentContainerStyle={{ paddingTop: 6, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
            <XStack alignItems="center" gap={6}>
              <XStack backgroundColor={GREEN} paddingHorizontal={9} paddingVertical={4} borderRadius={10}>
                <TText fontFamily={F.b} fontSize={10.5} color="#FFF">{cat.label}</TText>
              </XStack>
              <TText fontFamily={F.m} fontSize={12} color="rgba(255,255,255,0.75)" flex={1} numberOfLines={1}>
                {[item.source_name, timeAgo(item.published_at)].filter(Boolean).join(" · ")}
              </TText>
            </XStack>
            <TText fontFamily={F.b} fontSize={18} color="#FFF" lineHeight={24} marginTop={8}>{item.title}</TText>
            {paras.length ? paras.slice(0, 8).map((p, i) => (
              <TText key={i} fontFamily={F.r} fontSize={14.5} color="rgba(255,255,255,0.92)" lineHeight={21} marginTop={8}>{p}</TText>
            )) : (
              <TText fontFamily={F.r} fontSize={14} color="rgba(255,255,255,0.75)" marginTop={8}>{isVideo ? `Video from ${item.source_name || "Nigerian TV news"}.` : "Tap Read full story for the details."}</TText>
            )}
          </ScrollView>
          <XStack paddingHorizontal={14} gap={10} marginTop={6}>
            <TouchableOpacity onPress={onOpen} activeOpacity={0.85}>
              <XStack alignItems="center" gap={6} backgroundColor="rgba(255,255,255,0.95)" paddingHorizontal={14} height={36} borderRadius={18}>
                <TText fontFamily={F.b} fontSize={13} color="#0B0F0D">Read full story</TText>
                <Feather name="arrow-right" size={14} color="#0B0F0D" />
              </XStack>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setMore(false)} activeOpacity={0.85}>
              <XStack alignItems="center" gap={4} backgroundColor="rgba(255,255,255,0.18)" paddingHorizontal={14} height={36} borderRadius={18}>
                <TText fontFamily={F.b} fontSize={13} color="#FFF">Less</TText>
                <Feather name="chevron-down" size={15} color="#FFF" />
              </XStack>
            </TouchableOpacity>
          </XStack>
        </YStack>
      )}
    </View>
  );
};

/** Pull-down refresh, like TikTok: anything new comes first, then the rest in a fresh order
 *  (and never the one you were just watching at the top again). */
const freshSet = <T extends { id: string }>(list: T[], before: T[], current?: string) => {
  const seen = new Set(before.map((x) => x.id));
  const fresh = list.filter((x) => !seen.has(x.id));
  const rest = list.filter((x) => seen.has(x.id));
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const out = [...fresh, ...rest];
  if (out.length > 1 && out[0].id === current) out.push(out.shift()!);
  return out;
};

/** Videos and stories mixed: two videos, then a story, and so on (whatever is left goes at the end). */
const mixNews = (videos: NewsItem[], stories: NewsItem[]) => {
  const out: NewsItem[] = [];
  let v = 0, s = 0;
  while (v < videos.length || s < stories.length) {
    for (let k = 0; k < 2 && v < videos.length; k++) out.push(videos[v++]);
    if (s < stories.length) out.push(stories[s++]);
  }
  return out;
};

// ---------------------------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------------------------
const ReelsScreen = ({ navigation, route }: any) => {
  useFreshFonts();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const actions = usePostActions(navigation);
  const collection: { title: string; reels: Reel[]; index: number } | undefined = route.params?.collection;
  // Stromreels first; News only when asked for
  const [tab, setTab] = useState<Tab>(route.params?.tab === "news" && !collection && !route.params?.reelId ? "news" : "reels");
  const [height, setHeight] = useState(Dimensions.get("window").height);
  const [appActive, setAppActive] = useState(true);
  const [me, setMe] = useState<string | null>(null);

  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(!collection);
  const [failedVideos, setFailedVideos] = useState<Set<string>>(new Set());
  const [reels, setReels] = useState<Reel[]>(collection?.reels || []);
  const [reelsLoading, setReelsLoading] = useState(!collection);
  const [reelsError, setReelsError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(!collection);
  const [active, setActive] = useState<{ news: number; reels: number }>({ news: 0, reels: collection?.index || 0 });
  const [moreOpen, setMoreOpen] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null); // "New reels" / "Taiwo reposted a reel"
  const circle = useRef<Set<string>>(new Set());
  const meRef = useRef<string | null>(null);
  const reelsRef = useRef<Reel[]>([]);
  reelsRef.current = reels;

  const [commentsFor, setCommentsFor] = useState<Reel | null>(null);
  const [shareReel, setShareReel] = useState<Reel | null>(null);
  const reelsList = useRef<FlatList<Reel>>(null);

  useEffect(() => { getMyUserId().then((id) => { setMe(id); meRef.current = id; }); }, []);

  // LIVE: new reels, likes, reposts and comments from everyone, as they happen
  useEffect(() => {
    if (collection) return;
    loadReelCircle().then((c) => { circle.current = c; });
    const bump = (reelId: string, field: "like_count" | "repost_count" | "comment_count", d: number) =>
      setReels((prev) => prev.map((r) => (r.id === reelId ? { ...r, [field]: Math.max(0, (r[field] || 0) + d) } : r)));
    return subscribeToReelActivity((a) => {
      const me = meRef.current;
      if (a.kind === "reel") {
        if (a.reel?.user_id && a.reel.user_id === me) return;
        if (!reelsRef.current.some((r) => r.id === a.reel?.id)) setFresh(`New reel from ${String(a.reel?.author_name || "someone").split(" ")[0]}`);
        return;
      }
      if (a.userId === me) return; // my own taps are already on screen
      if (a.kind === "like") bump(a.reelId, "like_count", a.on ? 1 : -1);
      if (a.kind === "comment") bump(a.reelId, "comment_count", a.on ? 1 : -1);
      if (a.kind === "repost") {
        bump(a.reelId, "repost_count", a.on ? 1 : -1);
        if (a.on && circle.current.has(a.userId)) setFresh("Someone you know reposted a reel");
      }
    });
  }, [collection]);
  useEffect(() => {
    // Sound plays even when the iPhone's silent switch is on (like TikTok)
    ExpoAudio?.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => onNewsChanged((id, patch) => setNews((prev) => patchNewsList(prev, id, patch))), []);
  useEffect(() => onReelChanged((id, patch) => setReels((prev) => (patch === null ? prev.filter((r) => r.id !== id) : prev.map((r) => (r.id === id ? { ...r, ...patch } : r))))), []);
  useEffect(() => onReelPosted((r) => {
    if (collection) return;
    setTab("reels");
    setReels((prev) => [r, ...prev.filter((p) => p.id !== r.id)]);
    setActive((a) => ({ ...a, reels: 0 }));
    setTimeout(() => reelsList.current?.scrollToOffset({ offset: 0, animated: false }), 80);
  }), [collection]);

  const newsRef = useRef<NewsItem[]>([]);
  newsRef.current = news;
  const loadNewsReels = useCallback(async (refresh = false) => {
    if (!refresh) setNewsLoading(true);
    const [videos, stories] = await Promise.all([loadNews({ limit: 40, videos: "only" }), loadNews({ limit: 60 })]);
    // Stories with a photo first, so the reel is visual; the rest after
    const withPhoto = stories.filter((n) => n.images?.[0] || n.image_url);
    const without = stories.filter((n) => !(n.images?.[0] || n.image_url));
    if (refresh && (videos.length || stories.length)) {
      const prev = newsRef.current;
      const current = prev[activeRef.current.news]?.id;
      setNews(mixNews(freshSet(videos, prev, current), [...freshSet(withPhoto, prev, current), ...without]));
    } else if (!refresh) {
      setNews(mixNews(videos, [...withPhoto, ...without]));
    }
    setNewsLoading(false);
  }, []);

  const loadUserReels = useCallback(async (reset: boolean) => {
    if (collection) return;
    if (reset) { setReelsLoading(true); setReelsError(null); } else setLoadingMore(true);
    try {
      // The list may be shuffled after a refresh, so continue from the oldest one we have
      const before = reset ? null : reels.reduce<string | null>((min, r) => { const t = r.sort_at || r.created_at; return !min || t < min ? t : min; }, null);
      const list = await loadReels(before, 12);
      setReels((prev) => {
        const merged = reset ? list : [...prev, ...list.filter((r) => !prev.some((p) => p.id === r.id))];
        // Opened from a shared reel → that one first
        const want = route.params?.reelId;
        if (reset && want) {
          const i = merged.findIndex((r) => r.id === want);
          if (i > 0) return [merged[i], ...merged.slice(0, i), ...merged.slice(i + 1)];
        }
        return merged;
      });
      setHasMore(list.length === 12);
    } catch (e) {
      if (reset) setReelsError(reelErrorMessage(e));
    } finally {
      setReelsLoading(false);
      setLoadingMore(false);
    }
  }, [reels, route.params?.reelId, collection]);

  useEffect(() => { if (!collection) { loadNewsReels(); loadUserReels(true); } }, []);

  // Pull down at the top → a new set (TikTok style)
  const [refreshing, setRefreshing] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const onRefresh = async () => {
    setRefreshing(true);
    setFresh(null);
    try {
      if (tab === "news") {
        await loadNewsReels(true);
        setActive((a) => ({ ...a, news: 0 }));
      } else if (!collection) {
        const list = await loadReels(null, 30);
        const prev = reelsRef.current;
        setReels(freshSet(list, prev, prev[activeRef.current.reels]?.id));
        setHasMore(list.length === 30);
        setReelsError(null);
        setActive((a) => ({ ...a, reels: 0 }));
      }
    } catch (e) {
      if (tab === "reels") Alert.alert("Couldn't refresh", reelErrorMessage(e));
    } finally {
      setRefreshing(false);
    }
  };
  const refresher = (
    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" colors={[GREEN]} progressViewOffset={insets.top + 56} />
  );

  const viewConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onNewsViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const i = viewableItems[0]?.index;
    if (typeof i === "number") setActive((a) => ({ ...a, news: i }));
  }).current;
  const onReelsViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const i = viewableItems[0]?.index;
    if (typeof i === "number") setActive((a) => ({ ...a, reels: i }));
  }).current;

  const screenPaused = !focused || !appActive || !!commentsFor || !!shareReel;
  const bottomInset = insets.bottom + 6;

  // The Strompulse news music, under stories that have no video
  const bed = useLoopSound(NEWS_BED);
  const activeNews = news[active.news];
  const storyPlaying = tab === "news" && !screenPaused && !!activeNews && !(activeNews.video_id && !failedVideos.has(activeNews.id));
  useEffect(() => {
    if (!bed) return;
    try {
      if (storyPlaying) { bed.volume = 0.55; bed.play(); } else bed.pause();
    } catch {}
  }, [storyPlaying, bed]);

  const openCreate = () => navigation.navigate("CreateReelScreen");
  const openMyProfile = () => { if (me) navigation.navigate("ReelProfileScreen", { userId: me }); };

  const likeReel = (r: Reel) => toggleReelLike(r).catch((e) => Alert.alert("Couldn't like", reelErrorMessage(e)));
  const repostReel = (r: Reel) => toggleReelRepost(r).catch((e) => Alert.alert("Couldn't repost", reelErrorMessage(e)));
  const saveReel = (r: Reel) => toggleReelSave(r).catch((e) => Alert.alert("Couldn't save", reelErrorMessage(e)));
  const openProfile = (r: Reel) => navigation.navigate("ReelProfileScreen", { userId: r.user_id, author: r.author_name });
  const reelMenu = (r: Reel) => Alert.alert("Your reel", undefined, [
    { text: "Edit caption, place or topic", onPress: () => navigation.navigate("CreateReelScreen", { edit: r }) },
    { text: "Delete reel", style: "destructive", onPress: () => Alert.alert("Delete this reel?", "It will be removed for everyone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteReel(r).catch((e) => Alert.alert("Couldn't delete", reelErrorMessage(e))) },
    ]) },
    { text: "Cancel", style: "cancel" },
  ]);

  const empty = (title: string, body: string, action?: { label: string; onPress: () => void }) => (
    <YStack height={height} justifyContent="center" alignItems="center" paddingHorizontal={40}>
      <Ionicons name="film-outline" size={46} color="rgba(255,255,255,0.7)" />
      <TText fontFamily={F.b} fontSize={18} color="#FFF" marginTop={12} textAlign="center">{title}</TText>
      <TText fontFamily={F.r} fontSize={14} color="rgba(255,255,255,0.75)" marginTop={6} textAlign="center" lineHeight={20}>{body}</TText>
      {action && (
        <TouchableOpacity onPress={action.onPress} style={{ marginTop: 18 }}>
          <XStack height={44} paddingHorizontal={20} borderRadius={22} backgroundColor={GREEN} alignItems="center">
            <TText fontFamily={F.b} fontSize={14} color="#FFF">{action.label}</TText>
          </XStack>
        </TouchableOpacity>
      )}
    </YStack>
  );

  const getItemLayout = (_: any, index: number) => ({ length: height, offset: height * index, index });

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }} onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}>
      <StatusBar barStyle="light-content" />

      {tab === "news" ? (
        newsLoading && !news.length ? (
          <YStack flex={1} justifyContent="center" alignItems="center"><ActivityIndicator color="#FFF" /></YStack>
        ) : (
          <FlatList
            key="news"
            data={news}
            keyExtractor={(n) => n.id}
            pagingEnabled
            scrollEnabled={!moreOpen}
            refreshControl={refresher}
            showsVerticalScrollIndicator={false}
            decelerationRate="fast"
            getItemLayout={getItemLayout}
            windowSize={3}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            onViewableItemsChanged={onNewsViewable}
            viewabilityConfig={viewConfig}
            ListEmptyComponent={empty("No news right now", "Strompulse News updates every 15 minutes. Check back soon.")}
            renderItem={({ item, index }) => (
              <NewsPage
                item={item}
                active={focused && index === active.news}
                screenPaused={screenPaused}
                height={height}
                bottomInset={bottomInset}
                videoFailed={failedVideos.has(item.id)}
                onVideoFail={() => setFailedVideos((s) => (s.has(item.id) ? s : new Set(s).add(item.id)))}
                onLike={() => actions.likeNews(item)}
                onComments={() => navigation.navigate("NewsDetailScreen", { newsId: item.id, news: item, toComments: true })}
                onRepost={() => actions.repost({ news: item })}
                onShare={() => actions.shareNews(item)}
                onOpen={() => navigation.navigate("NewsDetailScreen", { newsId: item.id, news: item })}
                onMoreChange={setMoreOpen}
              />
            )}
          />
        )
      ) : reelsLoading && !reels.length ? (
        <YStack flex={1} justifyContent="center" alignItems="center"><ActivityIndicator color="#FFF" /></YStack>
      ) : reelsError && !reels.length ? (
        empty("Couldn't load Stromreels", reelsError, { label: "Try again", onPress: () => loadUserReels(true) })
      ) : (
        <FlatList
          key="reels"
          ref={reelsList}
          refreshControl={collection ? undefined : refresher}
          data={reels}
          keyExtractor={(r) => r.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          decelerationRate="fast"
          getItemLayout={getItemLayout}
          initialScrollIndex={collection?.index && collection.index < reels.length ? collection.index : undefined}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          onViewableItemsChanged={onReelsViewable}
          viewabilityConfig={viewConfig}
          onEndReached={() => { if (hasMore && !loadingMore) loadUserReels(false); }}
          onEndReachedThreshold={1.5}
          ListEmptyComponent={empty("No reels yet", "Be the first to show people what is happening around you.", { label: "Post a reel", onPress: openCreate })}
          renderItem={({ item, index }) => (
            <ReelPage
              reel={item}
              active={index === active.reels}
              near={Math.abs(index - active.reels) <= 1}
              screenPaused={screenPaused || tab !== "reels"}
              height={height}
              bottomInset={bottomInset}
              me={me}
              onLike={() => likeReel(item)}
              onComments={() => setCommentsFor(item)}
              onRepost={() => repostReel(item)}
              onSave={() => saveReel(item)}
              onShare={() => setShareReel(item)}
              onProfile={() => openProfile(item)}
              onMore={() => reelMenu(item)}
              onMessage={() => { if (item.user_id) messageUser(navigation, item.user_id, item.author_name); }}
              onReposter={() => { if (item.reposter_id) navigation.navigate("ReelProfileScreen", { userId: item.reposter_id, author: item.reposter_name }); }}
            />
          )}
        />
      )}

      {/* Top: back · News | Stromreels · my reels · post */}
      <XStack position="absolute" top={insets.top + 6} left={0} right={0} paddingHorizontal={12} alignItems="center" justifyContent="space-between" pointerEvents="box-none">
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Back">
          <YStack width={40} height={40} borderRadius={20} backgroundColor="rgba(0,0,0,0.3)" justifyContent="center" alignItems="center">
            <Feather name="chevron-left" size={24} color="#FFF" />
          </YStack>
        </TouchableOpacity>
        {collection ? (
          <TText fontFamily={F.b} fontSize={16} color="#FFF" style={shadowText} numberOfLines={1} flex={1} textAlign="center" marginHorizontal={10}>{collection.title}</TText>
        ) : (
          <XStack gap={18} alignItems="center">
            {(["reels", "news"] as Tab[]).map((t) => {
              const on = tab === t;
              return (
                <TouchableOpacity key={t} onPress={() => setTab(t)} activeOpacity={0.8}>
                  <YStack alignItems="center">
                    <TText fontFamily={F.b} fontSize={17} color={on ? "#FFF" : "rgba(255,255,255,0.65)"} style={shadowText}>{t === "news" ? "News" : "Stromreels"}</TText>
                    <YStack marginTop={4} width={on ? 26 : 0} height={3} borderRadius={2} backgroundColor="#FFF" />
                  </YStack>
                </TouchableOpacity>
              );
            })}
          </XStack>
        )}
        <XStack gap={8} alignItems="center">
          {!collection && (
            <TouchableOpacity onPress={openMyProfile} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} accessibilityLabel="My Stromreels">
              <YStack width={36} height={36} borderRadius={18} backgroundColor="rgba(0,0,0,0.3)" justifyContent="center" alignItems="center">
                <Ionicons name="person-circle-outline" size={25} color="#FFF" />
              </YStack>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={openCreate} hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }} accessibilityLabel="Post a reel">
            <YStack width={36} height={36} borderRadius={18} backgroundColor={GREEN} justifyContent="center" alignItems="center">
              <Feather name="plus" size={21} color="#FFF" />
            </YStack>
          </TouchableOpacity>
        </XStack>
      </XStack>

      {/* Something new arrived while watching */}
      {!!fresh && tab === "reels" && !collection && (
        <TouchableOpacity
          onPress={() => { setFresh(null); loadUserReels(true); setActive((a) => ({ ...a, reels: 0 })); setTimeout(() => reelsList.current?.scrollToOffset({ offset: 0, animated: false }), 300); }}
          activeOpacity={0.85}
          style={{ position: "absolute", top: insets.top + 58, alignSelf: "center" }}
        >
          <XStack alignItems="center" gap={6} backgroundColor={GREEN} paddingHorizontal={14} height={34} borderRadius={17} style={{ shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
            <Feather name="arrow-up" size={14} color="#FFF" />
            <TText fontFamily={F.b} fontSize={13} color="#FFF">{fresh}</TText>
          </XStack>
        </TouchableOpacity>
      )}

      <ReelComments reel={commentsFor} me={me} onClose={() => setCommentsFor(null)} />
      <SharePostSheet post={null} reel={shareReel} onClose={() => setShareReel(null)} navigation={navigation} />
      {actions.sheets}
    </View>
  );
};

export default ReelsScreen;
