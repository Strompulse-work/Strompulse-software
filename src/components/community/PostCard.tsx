// src/components/community/PostCard.tsx — one post in a feed, plus the shared post actions
// (like, comment, share to chats, save, edit, delete, report, block, message the author)
import React, { useEffect, useState } from "react";
import { TouchableOpacity, Image, Alert, Dimensions } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import {
  Post, PostMedia, toggleLike, toggleSave, deletePost, editPost, blockUser, emitPostChanged,
  communityErrorMessage, timeAgo, compactCount, TIER_LABEL, onPostChanged,
} from "../../utils/communities";
import { openDirectChat, chatErrorMessage } from "../../utils/chat";
import { useCColors, Avatar, CategoryPill, TagPill, GREEN } from "./ui";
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
            { label: "Edit post", icon: "edit-2", onPress: () => navigation.navigate("CreatePostScreen", { editPost: p }) },
            { label: p.comments_enabled ? "Turn off comments" : "Turn on comments", icon: p.comments_enabled ? "message-square" : "message-circle", onPress: () => toggleComments(p) },
            { label: "Share", icon: "send", onPress: () => setSharePost(p) },
            { label: "Delete post", icon: "trash-2", destructive: true, onPress: () => confirmDelete(p, opts?.onDeleted) },
          ]
        : [
            { label: p.saved_by_me ? "Remove from saved" : "Save post", icon: "bookmark", onPress: () => save(p) },
            { label: "Share", icon: "send", onPress: () => setSharePost(p) },
            { label: `Message ${first}`, icon: "message-circle", hint: "Ask them about this post privately", onPress: () => messageUser(p.author_id, p.author_name) },
            { label: "Report post", icon: "flag", destructive: true, onPress: () => setReportTarget({ postId: p.id, userId: p.author_id, label: "post" }) },
            { label: `Block ${first}`, icon: "slash", destructive: true, onPress: () => confirmBlock(p.author_id, p.author_name, opts?.onDeleted) },
          ],
    });
  };

  const sheets = (
    <>
      <SharePostSheet post={sharePost} onClose={() => setSharePost(null)} navigation={navigation} />
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
      <ActionSheet config={sheet} onClose={() => setSheet(null)} />
      <MediaViewer visible={!!viewer} media={viewer?.media || []} startIndex={viewer?.index || 0} onClose={() => setViewer(null)} />
    </>
  );

  return {
    like, save, openMenu, openProfile, messageUser, confirmBlock,
    share: (p: Post) => setSharePost(p),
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
export const MediaGrid = ({ media, onOpen, width }: { media: PostMedia[]; onOpen: (i: number) => void; width: number }) => {
  const c = useCColors();
  if (!media.length) return null;
  const gap = 4;
  const tile = (m: PostMedia, i: number, w: number, h: number) => (
    <TouchableOpacity key={m.url} activeOpacity={0.9} onPress={() => onOpen(i)}>
      <YStack width={w} height={h} borderRadius={12} overflow="hidden" backgroundColor={m.type === "video" ? "#0B0F0D" : c.soft}>
        {m.type === "image" ? (
          <Image source={{ uri: m.url }} style={{ width: w, height: h }} resizeMode="cover" />
        ) : (
          <YStack flex={1} justifyContent="center" alignItems="center">
            <YStack width={52} height={52} borderRadius={26} backgroundColor="rgba(255,255,255,0.18)" justifyContent="center" alignItems="center">
              <Feather name="play" size={24} color="#FFF" style={{ marginLeft: 3 }} />
            </YStack>
            <XStack position="absolute" bottom={8} left={10} alignItems="center" gap={5}>
              <Feather name="video" size={11} color="#FFF" />
              <TText fontFamily="Chirp-Bold" fontSize={11} color="#FFF">
                {m.duration ? `${Math.floor(m.duration / 60)}:${String(Math.round(m.duration % 60)).padStart(2, "0")}` : "Video"}
              </TText>
            </XStack>
          </YStack>
        )}
      </YStack>
    </TouchableOpacity>
  );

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
};

const PostCard = ({ post: p, actions, navigation, full, showCommunity = true, horizontalPadding = 16, onDeleted }: Props) => {
  const c = useCColors();
  const [expanded, setExpanded] = useState(false);
  const mediaWidth = Dimensions.get("window").width - horizontalPadding * 2 - 28;
  const open = () => { if (!full) navigation.navigate("PostDetailScreen", { postId: p.id, post: p }); };
  const longBody = (p.body || "").length > 260;

  return (
    <YStack backgroundColor={c.cardBg} borderRadius={22} borderWidth={1} borderColor={p.tag === "alert" ? "#FCA5A5" : c.divider} padding={14} marginBottom={12}>
      {/* Author row */}
      <XStack alignItems="center" marginBottom={10}>
        <TouchableOpacity onPress={() => actions.openProfile(p.author_id, p.author_name)} activeOpacity={0.8}>
          <Avatar name={p.author_name} size={38} />
        </TouchableOpacity>
        <YStack flex={1} marginLeft={10}>
          <XStack alignItems="center" gap={6}>
            <TouchableOpacity onPress={() => actions.openProfile(p.author_id, p.author_name)} style={{ flexShrink: 1 }}>
              <TText fontFamily="Chirp-Heavy" fontSize={14} color={c.text} numberOfLines={1}>{p.is_mine ? `${p.author_name} (You)` : p.author_name}</TText>
            </TouchableOpacity>
            <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub}>· {timeAgo(p.created_at)}{p.edited_at ? " · edited" : ""}</TText>
          </XStack>
          {showCommunity ? (
            <TouchableOpacity onPress={() => navigation.navigate("CommunityDetailScreen", { communityId: p.community_id, name: p.community_name })}>
              <XStack alignItems="center" gap={4} marginTop={1}>
                <Feather name="users" size={10} color={GREEN} />
                <TText fontFamily="Chirp-Bold" fontSize={11} color={GREEN} numberOfLines={1}>{p.community_name}</TText>
                {!p.is_member && <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>· {TIER_LABEL[p.community_tier]?.split(" ·")[0]}</TText>}
              </XStack>
            </TouchableOpacity>
          ) : null}
        </YStack>
        <CategoryPill category={p.category} small />
        <TouchableOpacity onPress={() => actions.openMenu(p, { onDeleted })} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ marginLeft: 8 }}>
          <Feather name="more-horizontal" size={18} color={c.sub} />
        </TouchableOpacity>
      </XStack>

      {/* Text */}
      <TouchableOpacity activeOpacity={full ? 1 : 0.85} onPress={open} disabled={full}>
        {p.tag !== "update" && <XStack marginBottom={6}><TagPill tag={p.tag} /></XStack>}
        <TText fontFamily="Chirp-Heavy" fontSize={full ? 18 : 16} color={c.text} lineHeight={full ? 24 : 21} marginBottom={p.body ? 4 : 8}>{p.title}</TText>
        {!!p.body && (
          <>
            <TText fontFamily="Chirp-Regular" fontSize={14} color={c.text} lineHeight={20} numberOfLines={full || expanded ? undefined : 5} marginBottom={longBody && !full ? 2 : 10}>
              {p.body}
            </TText>
            {longBody && !full && (
              <TouchableOpacity onPress={() => setExpanded((x) => !x)}>
                <TText fontFamily="Chirp-Bold" fontSize={13} color={GREEN} marginBottom={10}>{expanded ? "Show less" : "Read more"}</TText>
              </TouchableOpacity>
            )}
          </>
        )}
      </TouchableOpacity>

      {p.media.length > 0 && (
        <YStack marginBottom={10}>
          <MediaGrid media={p.media} width={mediaWidth} onOpen={(i) => actions.viewMedia(p.media, i)} />
        </YStack>
      )}

      {/* Actions */}
      <XStack alignItems="center" paddingTop={8} borderTopWidth={1} borderColor={c.divider} gap={4}>
        <TouchableOpacity onPress={() => actions.like(p)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <Feather name="heart" size={17} color={p.liked_by_me ? "#EF4444" : c.sub} style={p.liked_by_me ? { opacity: 1 } : undefined} />
          <TText fontFamily="Chirp-Bold" fontSize={13} color={p.liked_by_me ? "#EF4444" : c.sub} marginLeft={6}>{compactCount(p.like_count)}</TText>
        </TouchableOpacity>
        <TouchableOpacity onPress={open} disabled={full} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <Feather name={p.comments_enabled ? "message-circle" : "message-square"} size={17} color={c.sub} />
          <TText fontFamily="Chirp-Bold" fontSize={13} color={c.sub} marginLeft={6}>
            {p.comments_enabled ? compactCount(p.comment_count) : "Off"}
          </TText>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => actions.share(p)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingRight: 14 }}>
          <Feather name="send" size={16} color={c.sub} />
          <TText fontFamily="Chirp-Bold" fontSize={13} color={c.sub} marginLeft={6}>{p.share_count ? compactCount(p.share_count) : "Share"}</TText>
        </TouchableOpacity>
        <YStack flex={1} />
        {!p.is_mine && (
          <TouchableOpacity onPress={() => actions.messageUser(p.author_id, p.author_name)} style={{ paddingVertical: 4, paddingHorizontal: 8 }}>
            <Feather name="mail" size={17} color={c.sub} />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => actions.save(p)} style={{ paddingVertical: 4, paddingLeft: 8 }}>
          <Feather name="bookmark" size={17} color={p.saved_by_me ? GREEN : c.sub} />
        </TouchableOpacity>
      </XStack>
    </YStack>
  );
};

export default PostCard;
