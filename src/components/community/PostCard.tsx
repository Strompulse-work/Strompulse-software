// src/components/community/PostCard.tsx — one post in a feed, plus the shared post actions
// (like, comment, share to chats, save, edit, delete, report, block, message the author)
import React, { useEffect, useState } from "react";
import { TouchableOpacity, Image, Alert, Dimensions } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Play, VideoCamera, UsersThree, DotsThree, Heart, ChatCircle, PaperPlaneTilt, EnvelopeSimple, BookmarkSimple, Lightning, SealCheck, Repeat } from "phosphor-react-native";
import { NewsItem, toggleNewsLike, toggleNewsSave, hideNews } from "../../utils/news";
import { toggleRepost } from "../../utils/reposts";
import {
  Post, PostMedia, toggleLike, toggleSave, deletePost, editPost, blockUser, emitPostChanged,
  communityErrorMessage, timeAgo, compactCount, onPostChanged,
} from "../../utils/communities";
import { openDirectChat, chatErrorMessage } from "../../utils/chat";
import { useCColors, Avatar, CategoryPill, TagPill } from "./ui";
import { F } from "../../theme/fresh";
import SharePostSheet from "./SharePostSheet";
import ReportSheet, { ReportTarget } from "./ReportSheet";
import ActionSheet, { SheetConfig } from "./ActionSheet";
import MediaViewer from "./MediaViewer";

// ---------------------------------------------------------------------------------------------
// Shared actions (one set of sheets per screen)
// ---------------------------------------------------------------------------------------------
export type PostActions = ReturnType<typeof usePostActions>;

export function usePostActions(navigation: any) {
  const [sharePost, setSharePost] = useState<Post | null>(null);
  const [shareNewsItem, setShareNewsItem] = useState<NewsItem | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget>(null);
  const [sheet, setSheet] = useState<SheetConfig>(null);
  const [viewer, setViewer] = useState<{ media: PostMedia[]; index: number } | null>(null);

  const like = async (p: Post) => {
    const liked = !p.liked_by_me;
    emitPostChanged(p.id, { liked_by_me: liked, like_count: Math.max(0, p.like_count + (liked ? 1 : -1)) });
    try {
      await toggleLike(p);
    } catch (e) {
      emitPostChanged(p.id, { liked_by_me: p.liked_by_me, like_count: p.like_count });
      Alert.alert("Couldn't like", communityErrorMessage(e));
    }
  };

  const save = async (p: Post) => {
    emitPostChanged(p.id, { saved_by_me: !p.saved_by_me });
    try {
      await toggleSave(p);
    } catch (e) {
      emitPostChanged(p.id, { saved_by_me: p.saved_by_me });
      Alert.alert("Couldn't save", communityErrorMessage(e));
    }
  };

  const repost = (p: Post) => { toggleRepost({ post: p }).catch((e) => Alert.alert("Couldn't repost", communityErrorMessage(e))); };

  const openProfile = (userId: string, name: string) => navigation.navigate("UserProfileScreen", { userId, name });

  const messageUser = async (userId: string, name: string) => {
    try {
      const id = await openDirectChat(userId);
      navigation.navigate("ChatScreen", { conversationId: id, title: name, kind: "direct" });
    } catch (e) {
      Alert.alert("Couldn't open chat", chatErrorMessage(e));
    }
  };

  const confirmBlock = (userId: string, name: string, after?: () => void) =>
    Alert.alert(`Block ${name}?`, "You won't see each other's posts or comments, and they can't message you. You can unblock them later from Saved & blocked.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block", style: "destructive",
        onPress: async () => {
          try {
            await blockUser(userId);
            after?.();
          } catch (e) {
            Alert.alert("Couldn't block", communityErrorMessage(e));
          }
        },
      },
    ]);

  const toggleComments = async (p: Post) => {
    try {
      await editPost(p.id, { category: p.category, tag: p.tag, title: p.title, body: p.body || "", media: p.media, commentsEnabled: !p.comments_enabled });
    } catch (e) {
      Alert.alert("Couldn't update", communityErrorMessage(e));
    }
  };

  const confirmDelete = (p: Post, after?: () => void) =>
    Alert.alert("Delete post?", "This removes the post, its photos/videos and all comments. It can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await deletePost(p.id);
            after?.();
          } catch (e) {
            Alert.alert("Couldn't delete", communityErrorMessage(e));
          }
        },
      },
    ]);

  const openMenu = (p: Post, opts?: { onDeleted?: () => void }) => {
    const first = p.author_name.split(" ")[0];
    setSheet({
      title: p.title,
      subtitle: `${p.author_name} · ${p.community_name}`,
      options: p.is_mine
        ? [
            { label: p.reposted_by_me ? "Undo repost" : "Repost", icon: "repeat", onPress: () => repost(p) },
            { label: "Edit post", icon: "edit-2", onPress: () => navigation.navigate("CreatePostScreen", { editPost: p }) },
            { label: p.comments_enabled ? "Turn off comments" : "Turn on comments", icon: p.comments_enabled ? "message-square" : "message-circle", onPress: () => toggleComments(p) },
            { label: "Share", icon: "send", onPress: () => setSharePost(p) },
            { label: "Delete post", icon: "trash-2", destructive: true, onPress: () => confirmDelete(p, opts?.onDeleted) },
          ]
        : [
            { label: p.saved_by_me ? "Remove from saved" : "Save post", icon: "bookmark", onPress: () => save(p) },
            { label: p.reposted_by_me ? "Undo repost" : "Repost", icon: "repeat", onPress: () => repost(p) },
            { label: "Share", icon: "send", onPress: () => setSharePost(p) },
            { label: `Message ${first}`, icon: "message-circle", hint: "Ask them about this post privately", onPress: () => messageUser(p.author_id, p.author_name) },
            { label: "Report post", icon: "flag", destructive: true, onPress: () => setReportTarget({ postId: p.id, userId: p.author_id, label: "post" }) },
            { label: `Block ${first}`, icon: "slash", destructive: true, onPress: () => confirmBlock(p.author_id, p.author_name, opts?.onDeleted) },
          ],
    });
  };

  const sheets = (
    <>
      <SharePostSheet post={sharePost} news={shareNewsItem} onClose={() => { setSharePost(null); setShareNewsItem(null); }} navigation={navigation} />
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
      <ActionSheet config={sheet} onClose={() => setSheet(null)} />
      <MediaViewer visible={!!viewer} media={viewer?.media || []} startIndex={viewer?.index || 0} onClose={() => setViewer(null)} />
    </>
  );

  return {
    like, save, openMenu, openProfile, messageUser, confirmBlock,
    repost: (item: { post?: Post; news?: NewsItem }) => toggleRepost(item).catch((e) => Alert.alert("Couldn't repost", communityErrorMessage(e))),
    share: (p: Post) => setSharePost(p),
    shareNews: (n: NewsItem) => setShareNewsItem(n),
    likeNews: (n: NewsItem) => toggleNewsLike(n).catch(() => Alert.alert("Couldn't like", "Check your internet connection and try again.")),
    saveNews: (n: NewsItem) => toggleNewsSave(n).catch(() => Alert.alert("Couldn't save", "Check your internet connection and try again.")),
    report: (t: ReportTarget) => setReportTarget(t),
    showSheet: (s: SheetConfig) => setSheet(s),
    viewMedia: (media: PostMedia[], index: number) => setViewer({ media, index }),
    sheets,
  };
}

/** Keeps a list of posts in step with likes/edits/deletes made anywhere in the app. */
export function usePostSync(setPosts: React.Dispatch<React.SetStateAction<Post[]>>) {
  useEffect(
    () =>
      onPostChanged((id, patch) =>
        setPosts((prev) => (patch === null ? prev.filter((x) => x.id !== id) : prev.map((x) => (x.id === id ? { ...x, ...patch } : x))))
      ),
    []
  );
}

// ---------------------------------------------------------------------------------------------
// Photos / video grid
// ---------------------------------------------------------------------------------------------
export const MediaGrid = ({ media, onOpen, width, compact }: { media: PostMedia[]; onOpen: (i: number) => void; width: number; compact?: boolean }) => {
  const c = useCColors();
  if (!media.length) return null;
  const gap = 4;
  const tile = (m: PostMedia, i: number, w: number, h: number) => (
    <TouchableOpacity key={m.url} activeOpacity={0.9} onPress={() => onOpen(i)}>
      <YStack width={w} height={h} borderRadius={18} overflow="hidden" backgroundColor={m.type === "video" ? "#0E110F" : c.soft}>
        {m.type === "image" ? (
          <Image source={{ uri: m.url }} style={{ width: w, height: h }} resizeMode="cover" />
        ) : (
          <YStack flex={1} justifyContent="center" alignItems="center">
            <YStack width={52} height={52} borderRadius={26} backgroundColor="rgba(255,255,255,0.18)" justifyContent="center" alignItems="center">
              <Play size={24} color="#FFF" weight="fill" />
            </YStack>
            <XStack position="absolute" bottom={8} left={10} alignItems="center" gap={5}>
              <VideoCamera size={12} color="#FFF" weight="fill" />
              <TText fontFamily={F.m} fontSize={11} color="#FFF">
                {m.duration ? `${Math.floor(m.duration / 60)}:${String(Math.round(m.duration % 60)).padStart(2, "0")}` : "Video"}
              </TText>
            </XStack>
          </YStack>
        )}
      </YStack>
    </TouchableOpacity>
  );

  // In feeds photos start small; tapping opens them full screen
  if (compact) {
    if (media.length === 1) return tile(media[0], 0, width, Math.round(width * 0.42));
    const size = Math.floor((width - gap * 3) / 4);
    const shown = media.slice(0, 4);
    return (
      <XStack gap={gap}>
        {shown.map((m, i) => tile(m, i, size, size))}
      </XStack>
    );
  }

  if (media.length === 1) {
    const m = media[0];
    const ratio = m.width && m.height ? Math.min(Math.max(m.height / m.width, 0.56), 1.25) : 0.62;
    return tile(m, 0, width, Math.round(width * ratio));
  }
  const half = (width - gap) / 2;
  if (media.length === 2) return <XStack gap={gap}>{media.map((m, i) => tile(m, i, half, half))}</XStack>;
  if (media.length === 3) {
    return (
      <XStack gap={gap}>
        {tile(media[0], 0, half, half * 2 + gap)}
        <YStack gap={gap}>{tile(media[1], 1, half, half)}{tile(media[2], 2, half, half)}</YStack>
      </XStack>
    );
  }
  return (
    <YStack gap={gap}>
      <XStack gap={gap}>{tile(media[0], 0, half, half * 0.8)}{tile(media[1], 1, half, half * 0.8)}</XStack>
      <XStack gap={gap}>{tile(media[2], 2, half, half * 0.8)}{tile(media[3], 3, half, half * 0.8)}</XStack>
    </YStack>
  );
};

// "Taiwo reposted" above a card in the feed
export type RepostedBy = { id: string; name: string; isMe?: boolean };
const RepostedLine = ({ by, actions }: { by: RepostedBy; actions: PostActions }) => {
  const c = useCColors();
  return (
    <TouchableOpacity onPress={() => actions.openProfile(by.id, by.name)} activeOpacity={0.7}>
      <XStack alignItems="center" gap={6} marginBottom={10}>
        <Repeat size={14} color={c.sub} weight="bold" />
        <TText fontFamily={F.m} fontSize={12} color={c.sub} numberOfLines={1}>{by.isMe ? "You" : by.name} reposted</TText>
      </XStack>
    </TouchableOpacity>
  );
};

export const RepostButton = ({ on, count, onPress, size = 20 }: { on: boolean; count: number; onPress: () => void; size?: number }) => {
  const c = useCColors();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={on ? "Undo repost" : "Repost"} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 12 }}>
      <Repeat size={size} color={on ? c.accentText : c.text} weight={on ? "bold" : "regular"} />
      <TText fontFamily={F.m} fontSize={13} color={on ? c.accentText : c.sub} marginLeft={6}>{compactCount(count)}</TText>
    </TouchableOpacity>
  );
};

// ---------------------------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------------------------
type Props = {
  post: Post;
  actions: PostActions;
  navigation: any;
  full?: boolean;            // post detail: whole text, no tap-to-open
  showCommunity?: boolean;
  horizontalPadding?: number; // screen padding, to size photos
  onDeleted?: () => void;
  repostedBy?: RepostedBy;
};

const PostCard = ({ post: p, actions, navigation, full, showCommunity = true, horizontalPadding = 16, onDeleted, repostedBy }: Props) => {
  const c = useCColors();
  const [expanded, setExpanded] = useState(false);
  const mediaWidth = Dimensions.get("window").width - horizontalPadding * 2 - 28;
  const open = () => { if (!full) navigation.navigate("PostDetailScreen", { postId: p.id, post: p }); };
  const longBody = (p.body || "").length > 260;

  return (
    <YStack backgroundColor={c.cardBg} borderRadius={26} borderWidth={p.tag === "alert" ? 1.5 : 0} borderColor="#FCA5A5" padding={16} marginBottom={14} {...c.shadow}>
      {repostedBy && <RepostedLine by={repostedBy} actions={actions} />}
      {/* Author row */}
      <XStack alignItems="center" marginBottom={10}>
        <TouchableOpacity onPress={() => actions.openProfile(p.author_id, p.author_name)} activeOpacity={0.8}>
          <Avatar name={p.author_name} userId={p.author_id} size={38} />
        </TouchableOpacity>
        <YStack flex={1} marginLeft={10}>
          <XStack alignItems="center" gap={6}>
            <TouchableOpacity onPress={() => actions.openProfile(p.author_id, p.author_name)} style={{ flexShrink: 1 }}>
              <TText fontFamily={F.b} fontSize={14} color={c.text} numberOfLines={1}>{p.is_mine ? `${p.author_name} (You)` : p.author_name}</TText>
            </TouchableOpacity>
            <TText fontFamily={F.r} fontSize={12} color={c.sub}>· {timeAgo(p.created_at)}{p.edited_at ? " · edited" : ""}</TText>
          </XStack>
          {showCommunity ? (
            <TouchableOpacity disabled={p.community_tier !== "city"} onPress={() => navigation.navigate("CommunityDetailScreen", { communityId: p.community_id, name: p.community_name })}>
              <XStack alignItems="center" gap={4} marginTop={1}>
                <UsersThree size={12} color={c.accentText} weight="fill" />
                <TText fontFamily={F.m} fontSize={11} color={c.accentText} numberOfLines={1}>{p.community_tier === "city" ? p.community_name : p.community_tier === "region" ? "Everyone" : p.community_city || "Everyone"}</TText>
              </XStack>
            </TouchableOpacity>
          ) : null}
        </YStack>
        <CategoryPill category={p.category} small />
        <TouchableOpacity onPress={() => actions.openMenu(p, { onDeleted })} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ marginLeft: 8 }}>
          <DotsThree size={22} color={c.sub} weight="bold" />
        </TouchableOpacity>
      </XStack>

      {/* Text */}
      <TouchableOpacity activeOpacity={full ? 1 : 0.85} onPress={open} disabled={full}>
        {p.tag !== "update" && <XStack marginBottom={6}><TagPill tag={p.tag} /></XStack>}
        <TText fontFamily={F.b} fontSize={full ? 20 : 17} color={c.text} lineHeight={full ? 26 : 22} letterSpacing={-0.3} marginBottom={p.body ? 4 : 8}>{p.title}</TText>
        {!!p.body && (
          <>
            <TText fontFamily={F.r} fontSize={14.5} color={c.text} lineHeight={21} numberOfLines={full || expanded ? undefined : 5} marginBottom={longBody && !full ? 2 : 10}>
              {p.body}
            </TText>
            {longBody && !full && (
              <TouchableOpacity onPress={() => setExpanded((x) => !x)}>
                <TText fontFamily={F.m} fontSize={13} color={c.accentText} marginBottom={10}>{expanded ? "Show less" : "Read more"}</TText>
              </TouchableOpacity>
            )}
          </>
        )}
      </TouchableOpacity>

      {p.media.length > 0 && (
        <YStack marginBottom={10}>
          <MediaGrid media={p.media} width={mediaWidth} compact={!full} onOpen={(i) => actions.viewMedia(p.media, i)} />
        </YStack>
      )}

      {/* Actions */}
      <XStack alignItems="center" paddingTop={8} borderTopWidth={1} borderColor={c.divider} gap={4}>
        <TouchableOpacity onPress={() => actions.like(p)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <Heart size={20} color={p.liked_by_me ? "#EF4444" : c.text} weight={p.liked_by_me ? "fill" : "regular"} />
          <TText fontFamily={F.m} fontSize={13} color={p.liked_by_me ? "#EF4444" : c.sub} marginLeft={6}>{compactCount(p.like_count)}</TText>
        </TouchableOpacity>
        <TouchableOpacity onPress={open} disabled={full} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          {p.comments_enabled ? <ChatCircle size={20} color={c.text} /> : <ChatCircle size={20} color={c.sub} weight="duotone" />}
          <TText fontFamily={F.m} fontSize={13} color={c.sub} marginLeft={6}>
            {p.comments_enabled ? compactCount(p.comment_count) : "Off"}
          </TText>
        </TouchableOpacity>
        <RepostButton on={p.reposted_by_me} count={p.repost_count} onPress={() => actions.repost({ post: p })} />
        <TouchableOpacity onPress={() => actions.share(p)} accessibilityLabel="Share" style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 8 }}>
          <PaperPlaneTilt size={19} color={c.text} />
          {p.share_count > 0 && <TText fontFamily={F.m} fontSize={13} color={c.sub} marginLeft={6}>{compactCount(p.share_count)}</TText>}
        </TouchableOpacity>
        <YStack flex={1} />
        {!p.is_mine && (
          <TouchableOpacity onPress={() => actions.messageUser(p.author_id, p.author_name)} style={{ paddingVertical: 4, paddingHorizontal: 8 }}>
            <EnvelopeSimple size={20} color={c.text} />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => actions.save(p)} style={{ paddingVertical: 4, paddingLeft: 8 }}>
          <BookmarkSimple size={20} color={p.saved_by_me ? c.accentText : c.text} weight={p.saved_by_me ? "fill" : "regular"} />
        </TouchableOpacity>
      </XStack>
    </YStack>
  );
};

/** "⋯" on a news story: the person can hide stories they don't want to see. */
export const askHideNews = (item: NewsItem) =>
  Alert.alert("Don't want to see this?", "Hide this story and it won't show in your feed again.", [
    { text: "Cancel", style: "cancel" },
    { text: "Hide this story", style: "destructive", onPress: () => { hideNews(item.id); } },
  ]);

// ---------------------------------------------------------------------------------------------
// STROMPULSE NEWS — automated update card
// ---------------------------------------------------------------------------------------------
export const NewsCard = ({ item, actions, navigation, horizontalPadding = 16, repostedBy }: { item: NewsItem; actions: PostActions; navigation: any; horizontalPadding?: number; repostedBy?: RepostedBy }) => {
  const c = useCColors();
  const width = Dimensions.get("window").width - horizontalPadding * 2 - 28;
  const open = () => navigation.navigate("NewsDetailScreen", { newsId: item.id, news: item });
  const photos = (item.images?.length ? item.images : item.image_url ? [item.image_url] : []).map((url) => ({ type: "image" as const, url }));
  return (
    <YStack backgroundColor={c.cardBg} borderRadius={26} padding={16} marginBottom={14} {...c.shadow}>
      {repostedBy && <RepostedLine by={repostedBy} actions={actions} />}
      <XStack alignItems="center" marginBottom={10}>
        <YStack width={38} height={38} borderRadius={19} backgroundColor={c.greenSoft} justifyContent="center" alignItems="center">
          <Lightning size={20} color={c.accentText} weight="fill" />
        </YStack>
        <YStack flex={1} marginLeft={10}>
          <XStack alignItems="center" gap={4}>
            <TText fontFamily={F.b} fontSize={14} color={c.text}>Strompulse News</TText>
            <SealCheck size={15} color={c.accentText} weight="fill" />
          </XStack>
          <TText fontFamily={F.m} fontSize={10.5} color={c.sub} letterSpacing={0.6} numberOfLines={1}>AUTOMATED UPDATE · {timeAgo(item.published_at)}{item.source_name ? ` · ${item.source_name}` : ""}</TText>
        </YStack>
        <CategoryPill category={item.category} small />
        <TouchableOpacity onPress={() => askHideNews(item)} hitSlop={10} accessibilityLabel="More options for this story" style={{ marginLeft: 6, padding: 2 }}>
          <DotsThree size={22} color={c.sub} weight="bold" />
        </TouchableOpacity>
      </XStack>

      <TouchableOpacity activeOpacity={0.85} onPress={open}>
        <TText fontFamily={F.b} fontSize={16.5} color={c.text} lineHeight={22} letterSpacing={-0.3} marginBottom={item.summary ? 4 : 10}>{item.title}</TText>
        {!!item.summary && <TText fontFamily={F.r} fontSize={14} color={c.sub} lineHeight={20} numberOfLines={3} marginBottom={6}>{item.summary}</TText>}
        <TText fontFamily={F.m} fontSize={13} color={c.accentText} marginBottom={10}>Read full</TText>
      </TouchableOpacity>

      {photos.length > 0 && (
        <YStack marginBottom={10}>
          <MediaGrid media={photos} width={width} compact onOpen={(i) => actions.viewMedia(photos, i)} />
        </YStack>
      )}

      <XStack alignItems="center" paddingTop={8} borderTopWidth={1} borderColor={c.divider} gap={4}>
        <TouchableOpacity onPress={() => actions.likeNews(item)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <Heart size={20} color={item.liked_by_me ? "#EF4444" : c.text} weight={item.liked_by_me ? "fill" : "regular"} />
          <TText fontFamily={F.m} fontSize={13} color={item.liked_by_me ? "#EF4444" : c.sub} marginLeft={6}>{compactCount(item.like_count)}</TText>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.navigate("NewsDetailScreen", { newsId: item.id, news: item, toComments: true })} accessibilityLabel="Comments" style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <ChatCircle size={20} color={c.text} />
          <TText fontFamily={F.m} fontSize={13} color={c.sub} marginLeft={6}>{compactCount(item.comment_count)}</TText>
        </TouchableOpacity>
        <RepostButton on={item.reposted_by_me} count={item.repost_count} onPress={() => actions.repost({ news: item })} />
        <TouchableOpacity onPress={() => actions.shareNews(item)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <PaperPlaneTilt size={19} color={c.text} />
          <TText fontFamily={F.m} fontSize={13} color={c.sub} marginLeft={6}>Share</TText>
        </TouchableOpacity>
        <YStack flex={1} />
        <TouchableOpacity onPress={() => actions.saveNews(item)} style={{ paddingVertical: 4, paddingLeft: 8 }}>
          <BookmarkSimple size={20} color={item.saved_by_me ? c.accentText : c.text} weight={item.saved_by_me ? "fill" : "regular"} />
        </TouchableOpacity>
      </XStack>
    </YStack>
  );
};

export default PostCard;
