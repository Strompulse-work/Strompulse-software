// src/screens/NewsDetailScreen.tsx — one STROMPULSE NEWS automated update, read inside the app:
// full text, every photo (tap for full screen), like, comment, repost, save, share to chats, and the source.
// Params: { newsId: string, news?: NewsItem, toComments?: boolean }
import React, { useEffect, useRef, useState } from "react";
import { StatusBar, SafeAreaView, Platform, ScrollView, TouchableOpacity, Image, Dimensions, Linking, Alert, KeyboardAvoidingView } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Lightning, SealCheck, Heart, PaperPlaneTilt, BookmarkSimple, ArrowSquareOut, Images, ChatCircle, EyeSlash } from "phosphor-react-native";
import { useCColors, CategoryPill, EmptyState } from "../components/community/ui";
import { usePostActions, RepostButton, askHideNews } from "../components/community/PostCard";
import { useComments } from "../components/community/Comments";
import { SkeletonArticle } from "../components/Skeleton";
import { F, useFreshFonts } from "../theme/fresh";
import {
  NewsItem, getNews, onNewsChanged, emitNewsChanged, loadNewsComments, addNewsComment, deleteNewsComment, subscribeToNewsComments,
} from "../utils/news";
import { compactCount } from "../utils/communities";
import { BackButton } from "../components/BackButton";

const { width: SCREEN_W } = Dimensions.get("window");

const fullDate = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

const NewsDetailScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  useFreshFonts();
  const actions = usePostActions(navigation);
  const [news, setNews] = useState<NewsItem | null>(route.params?.news || null);
  const [loading, setLoading] = useState(!route.params?.news);
  const [missing, setMissing] = useState(false);
  // Hidden from here → close the story
  useEffect(() => onNewsChanged((id, patch) => { if (patch.hidden && id === (route.params?.newsId || news?.id)) navigation.goBack(); }), [news?.id]);

  useEffect(() => {
    getNews(route.params?.newsId)
      .then((n) => { if (n) setNews(n); else if (!route.params?.news) setMissing(true); })
      .finally(() => setLoading(false));
  }, [route.params?.newsId]);

  useEffect(() => onNewsChanged((id, patch) => setNews((n) => (n && n.id === id ? { ...n, ...patch } : n))), []);

  const newsId: string = route.params?.newsId || news?.id;
  const section = useComments({
    itemId: newsId,
    actions,
    canComment: true,
    load: loadNewsComments,
    add: addNewsComment,
    remove: deleteNewsComment,
    subscribe: subscribeToNewsComments,
    onCount: (n) => emitNewsChanged(newsId, { comment_count: n }),
    reportTarget: (cm) => ({ newsCommentId: cm.id, userId: cm.author_id, label: "comment" }),
  });
  useEffect(() => { section.refresh(); }, [newsId]);

  // Opened from the comment icon → start at the comments
  const scroller = useRef<ScrollView>(null);
  const jump = useRef(!!route.params?.toComments);
  const toComments = (y: number) => { if (jump.current) { jump.current = false; setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, y - 60), animated: true }), 250); } };

  const openSource = () => news && Linking.openURL(news.source_url).catch(() => Alert.alert("Couldn't open", "Check your internet connection and try again."));

  const photos = news ? (news.images?.length ? news.images : news.image_url ? [news.image_url] : []) : [];
  const media = photos.map((url) => ({ type: "image" as const, url }));
  const paragraphs = news ? (news.body || news.summary || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) : [];
  const onlySummary = !!news && !news.body;

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 16 : 6} paddingBottom={10} gap={10}>
          <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 4 }} />
          <TText flex={1} fontFamily={F.b} fontSize={16} color={c.text} numberOfLines={1}>Strompulse News</TText>
          {!!news && (
            <TouchableOpacity onPress={() => askHideNews(news)} hitSlop={10} accessibilityLabel="Hide this story" style={{ padding: 6 }}>
              <EyeSlash size={21} color={c.sub} weight="bold" />
            </TouchableOpacity>
          )}
        </XStack>

        {loading && !news ? (
          <SkeletonArticle />
        ) : missing || !news ? (
          <EmptyState icon="file-minus" title="Update not found" body="This automated update is no longer available." />
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView ref={scroller} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 30 }}>
            {/* Byline */}
            <XStack alignItems="center" marginTop={6} marginBottom={14}>
              <YStack width={42} height={42} borderRadius={21} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
                <Lightning size={22} color={c.accentText} weight="fill" />
              </YStack>
              <YStack flex={1} marginLeft={10}>
                <XStack alignItems="center" gap={4}>
                  <TText fontFamily={F.b} fontSize={15} color={c.text}>Strompulse News</TText>
                  <SealCheck size={16} color={c.accentText} weight="fill" />
                </XStack>
                <TText fontFamily={F.m} fontSize={10.5} color={c.sub} letterSpacing={0.6}>AUTOMATED UPDATE{news.source_name ? ` · ${news.source_name}` : ""}</TText>
              </YStack>
              <CategoryPill category={news.category} small />
            </XStack>

            <TText fontFamily={F.b} fontSize={23} color={c.text} lineHeight={30} letterSpacing={-0.5}>{news.title}</TText>
            <TText fontFamily={F.r} fontSize={12.5} color={c.sub} marginTop={6}>{fullDate(news.published_at)}{news.region ? ` · ${news.region}` : ""}</TText>

            {/* Photos — tap for full screen */}
            {media.length > 0 && (
              <YStack marginTop={16}>
                <TouchableOpacity activeOpacity={0.92} onPress={() => actions.viewMedia(media, 0)}>
                  <Image source={{ uri: media[0].url }} style={{ width: SCREEN_W - 36, height: Math.round((SCREEN_W - 36) * 0.62), borderRadius: 20, backgroundColor: c.soft }} resizeMode="cover" />
                  {media.length > 1 && (
                    <XStack position="absolute" bottom={10} right={10} backgroundColor="rgba(0,0,0,0.55)" borderRadius={12} paddingHorizontal={8} paddingVertical={4} alignItems="center" gap={4}>
                      <Images size={13} color="#FFF" weight="fill" />
                      <TText fontFamily={F.b} fontSize={11.5} color="#FFF">{media.length}</TText>
                    </XStack>
                  )}
                </TouchableOpacity>
                {media.length > 1 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 8 }}>
                    {media.slice(1).map((m, i) => (
                      <TouchableOpacity key={m.url} activeOpacity={0.9} onPress={() => actions.viewMedia(media, i + 1)}>
                        <Image source={{ uri: m.url }} style={{ width: 92, height: 70, borderRadius: 12, backgroundColor: c.soft }} resizeMode="cover" />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </YStack>
            )}

            {/* Story */}
            <YStack marginTop={18} gap={14}>
              {paragraphs.length ? paragraphs.map((p, i) => (
                <TText key={i} fontFamily={F.r} fontSize={15.5} color={c.text} lineHeight={24}>{p}</TText>
              )) : (
                <TText fontFamily={F.r} fontSize={15} color={c.sub} lineHeight={22}>No text came with this update.</TText>
              )}
              {onlySummary && (
                <TText fontFamily={F.r} fontSize={12.5} color={c.sub} lineHeight={18}>
                  {news.source_name || "The source"} only shares a short summary. Tap “Open original source” below for the whole story.
                </TText>
              )}
            </YStack>

            {/* Like · comment · repost · share · save */}
            <XStack alignItems="center" marginTop={22} paddingVertical={10} borderTopWidth={1} borderBottomWidth={1} borderColor={c.divider} gap={6}>
              <TouchableOpacity onPress={() => actions.likeNews(news)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 16 }}>
                <Heart size={22} color={news.liked_by_me ? "#EF4444" : c.text} weight={news.liked_by_me ? "fill" : "regular"} />
                <TText fontFamily={F.m} fontSize={14} color={news.liked_by_me ? "#EF4444" : c.sub} marginLeft={6}>{compactCount(news.like_count)}</TText>
              </TouchableOpacity>
              <TouchableOpacity onPress={section.focus} accessibilityLabel="Comment" style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 16 }}>
                <ChatCircle size={22} color={c.text} />
                <TText fontFamily={F.m} fontSize={14} color={c.sub} marginLeft={6}>{compactCount(news.comment_count)}</TText>
              </TouchableOpacity>
              <RepostButton on={news.reposted_by_me} count={news.repost_count} size={22} onPress={() => actions.repost({ news })} />
              <TouchableOpacity onPress={() => actions.shareNews(news)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 16 }}>
                <PaperPlaneTilt size={21} color={c.text} />
                <TText fontFamily={F.m} fontSize={14} color={c.sub} marginLeft={6}>Share</TText>
              </TouchableOpacity>
              <YStack flex={1} />
              <TouchableOpacity onPress={() => actions.saveNews(news)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4 }}>
                <BookmarkSimple size={22} color={news.saved_by_me ? c.accentText : c.text} weight={news.saved_by_me ? "fill" : "regular"} />
              </TouchableOpacity>
            </XStack>

            <TouchableOpacity onPress={openSource} style={{ marginTop: 16 }}>
              <XStack alignItems="center" justifyContent="center" gap={6} height={46} borderRadius={23} backgroundColor={c.soft}>
                <ArrowSquareOut size={17} color={c.text} />
                <TText fontFamily={F.b} fontSize={13.5} color={c.text}>Open original source{news.source_name ? ` · ${news.source_name}` : ""}</TText>
              </XStack>
            </TouchableOpacity>
            <TText fontFamily={F.r} fontSize={11.5} color={c.sub} textAlign="center" marginTop={10} lineHeight={16}>
              Collected automatically by Strompulse from public news sources about electricity, security and safety.
            </TText>

            {/* Comments */}
            <YStack marginTop={26} onLayout={(e: any) => toComments(e.nativeEvent.layout.y)}>
              <TText fontFamily={F.b} fontSize={17} color={c.text} marginBottom={14}>Comments{section.count ? ` (${section.count})` : ""}</TText>
              {section.threads.length ? section.threads.map(section.renderThread) : (
                <YStack alignItems="center" paddingVertical={20}>
                  <ChatCircle size={26} color={c.sub} />
                  <TText fontFamily={F.r} fontSize={13} color={c.sub} marginTop={8}>No comments yet. Start the conversation.</TText>
                </YStack>
              )}
            </YStack>
          </ScrollView>
          {section.composer}
          </KeyboardAvoidingView>
        )}
      </SafeAreaView>
      {actions.sheets}
    </YStack>
  );
};

export default NewsDetailScreen;
