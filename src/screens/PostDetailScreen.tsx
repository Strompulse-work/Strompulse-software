// src/screens/PostDetailScreen.tsx — a post with its comments and replies (live)
// Params: { postId: string, post?: Post, justPosted?: boolean }
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, RefreshControl,
} from "react-native";
import { GradientFill } from "../components/GreenGradient";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import {
  Post, PostComment, getPost, loadComments, addComment, deleteComment, subscribeToComments, onPostChanged, emitPostChanged,
  communityErrorMessage, looksAbusive, timeAgo,
} from "../utils/communities";
import { useCColors, GREEN, Avatar, EmptyState } from "../components/community/ui";
import PostCard, { usePostActions } from "../components/community/PostCard";

type Thread = { comment: PostComment; replies: PostComment[] };

const PostDetailScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const actions = usePostActions(navigation);
  const postId: string = route.params?.postId;

  const [post, setPost] = useState<Post | null>(route.params?.post || null);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(!route.params?.post);
  const [missing, setMissing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const leftRef = useRef(false);
  const leave = () => { if (!leftRef.current) { leftRef.current = true; navigation.goBack(); } };

  const refreshComments = useCallback(async () => {
    try { setComments(await loadComments(postId)); } catch {}
  }, [postId]);

  const load = useCallback(async () => {
    try {
      const p = await getPost(postId);
      if (!p) { setMissing(true); return; }
      setPost(p);
      await refreshComments();
    } catch {
      if (!post) setMissing(true);
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => { load(); }, []);
  useEffect(() => subscribeToComments(postId, refreshComments), [postId]);
  useEffect(() => onPostChanged((id, patch) => {
    if (id !== postId) return;
    if (patch === null) { leave(); return; }
    setPost((p) => (p ? { ...p, ...patch } : p));
  }), [postId]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  // Replies hang under their top-level comment
  const threads: Thread[] = useMemo(() => {
    const byId = new Map<string, PostComment>(comments.map((x) => [x.id, x] as [string, PostComment]));
    const rootOf = (x: PostComment): string => {
      let cur = x;
      let guard = 0;
      while (cur.parent_id && byId.has(cur.parent_id) && guard++ < 20) cur = byId.get(cur.parent_id)!;
      return cur.id;
    };
    const roots = comments.filter((x) => !x.parent_id || !byId.has(x.parent_id));
    return roots.map((r) => ({ comment: r, replies: comments.filter((x) => x.id !== r.id && x.parent_id && rootOf(x) === r.id) }));
  }, [comments]);

  const send = async () => {
    const body = text.trim();
    if (!body || !post) return;
    if (looksAbusive(body)) { Alert.alert("Please edit your comment", "It contains words that aren't allowed in StromPulse communities."); return; }
    setSending(true);
    try {
      await addComment(post.id, body, replyTo?.id);
      setText("");
      setReplyTo(null);
      await refreshComments();
      emitPostChanged(post.id, { comment_count: post.comment_count + 1 });
    } catch (e) {
      Alert.alert("Couldn't comment", communityErrorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const startReply = (cm: PostComment) => {
    setReplyTo(cm);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const commentMenu = (cm: PostComment) => {
    const first = cm.author_name.split(" ")[0];
    actions.showSheet({
      title: cm.author_name,
      subtitle: cm.body,
      options: [
        ...(post?.comments_enabled || post?.is_mine ? [{ label: "Reply", icon: "corner-up-left", onPress: () => startReply(cm) }] : []),
        ...(!cm.is_mine ? [
          { label: `Message ${first}`, icon: "message-circle", onPress: () => actions.messageUser(cm.author_id, cm.author_name) },
          { label: "View profile", icon: "user", onPress: () => actions.openProfile(cm.author_id, cm.author_name) },
        ] : []),
        ...(cm.can_delete ? [{
          label: "Delete comment", icon: "trash-2", destructive: true,
          onPress: async () => {
            try {
              await deleteComment(cm.id);
              await refreshComments();
              if (post) emitPostChanged(post.id, { comment_count: Math.max(0, post.comment_count - 1) });
            } catch (e) { Alert.alert("Couldn't delete", communityErrorMessage(e)); }
          },
        }] : []),
        ...(!cm.is_mine ? [
          { label: "Report comment", icon: "flag", destructive: true, onPress: () => actions.report({ commentId: cm.id, postId, userId: cm.author_id, label: "comment" }) },
          { label: `Block ${first}`, icon: "slash", destructive: true, onPress: () => actions.confirmBlock(cm.author_id, cm.author_name, refreshComments) },
        ] : []),
      ],
    });
  };

  const CommentRow = ({ cm, reply }: { cm: PostComment; reply?: boolean }) => {
    const parent = reply && cm.parent_id ? comments.find((x) => x.id === cm.parent_id) : null;
    return (
      <XStack paddingLeft={reply ? 46 : 0} marginTop={reply ? 10 : 0}>
        <TouchableOpacity onPress={() => actions.openProfile(cm.author_id, cm.author_name)}>
          <Avatar name={cm.author_name} userId={cm.author_id} size={reply ? 28 : 34} />
        </TouchableOpacity>
        <YStack flex={1} marginLeft={10}>
          <TouchableOpacity activeOpacity={0.8} onLongPress={() => commentMenu(cm)} delayLongPress={300}>
            <YStack backgroundColor={c.soft} borderRadius={16} borderTopLeftRadius={4} paddingHorizontal={12} paddingVertical={9}>
              <XStack alignItems="center" gap={6}>
                <TText fontFamily="Chirp-Heavy" fontSize={13} color={c.text} numberOfLines={1} flexShrink={1}>{cm.author_name}</TText>
                {post && cm.author_id === post.author_id && (
                  <YStack backgroundColor={c.greenSoft} paddingHorizontal={6} paddingVertical={1} borderRadius={6}>
                    <TText fontFamily="Chirp-Bold" fontSize={9} color={GREEN}>AUTHOR</TText>
                  </YStack>
                )}
              </XStack>
              <TText fontFamily="Chirp-Regular" fontSize={14} color={c.text} lineHeight={19} marginTop={2}>
                {parent && parent.parent_id ? <TText fontFamily="Chirp-Bold" color={GREEN}>@{parent.author_name.split(" ")[0]} </TText> : null}
                {cm.body}
              </TText>
            </YStack>
          </TouchableOpacity>
          <XStack alignItems="center" gap={16} marginTop={5} marginLeft={6}>
            <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub}>{timeAgo(cm.created_at)}</TText>
            {(post?.comments_enabled || post?.is_mine) && (
              <TouchableOpacity onPress={() => startReply(cm)}><TText fontFamily="Chirp-Bold" fontSize={11} color={c.sub}>Reply</TText></TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => commentMenu(cm)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Feather name="more-horizontal" size={14} color={c.sub} />
            </TouchableOpacity>
          </XStack>
        </YStack>
      </XStack>
    );
  };

  const canComment = !!post && (post.comments_enabled || post.is_mine);

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider }}>
            <Feather name="chevron-left" size={20} color={c.text} />
          </TouchableOpacity>
          <YStack flex={1} marginHorizontal={12}>
            <TText fontFamily="Chirp-Heavy" fontSize={16} color={c.text}>Post</TText>
            {post && (
              <TouchableOpacity onPress={() => navigation.navigate("CommunityDetailScreen", { communityId: post.community_id, name: post.community_name })}>
                <TText fontFamily="Chirp-Bold" fontSize={11} color={GREEN} numberOfLines={1}>{post.community_name}</TText>
              </TouchableOpacity>
            )}
          </YStack>
          {post && (
            <TouchableOpacity onPress={() => actions.openMenu(post, { onDeleted: leave })} style={{ padding: 8, backgroundColor: c.cardBg, borderRadius: 12, borderWidth: 1, borderColor: c.divider }}>
              <Feather name="more-horizontal" size={20} color={c.text} />
            </TouchableOpacity>
          )}
        </XStack>

        {loading ? (
          <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
        ) : missing || !post ? (
          <EmptyState icon="file-minus" title="Post not available" body="It may have been deleted, hidden after reports, or posted by someone you blocked." action="Go back" onAction={() => navigation.goBack()} />
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
            <FlatList
              data={threads}
              keyExtractor={(t) => t.comment.id}
              keyboardShouldPersistTaps="handled"
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}
              ListHeaderComponent={
                <YStack>
                  {route.params?.justPosted && (
                    <XStack backgroundColor={c.greenSoft} borderRadius={14} padding={12} alignItems="center" gap={8} marginBottom={10}>
                      <Feather name="check-circle" size={16} color={GREEN} />
                      <TText fontFamily="Chirp-Bold" fontSize={12.5} color={GREEN} flex={1}>Posted in {post.community_name}{post.tag === "alert" ? " — members are being notified." : "."}</TText>
                    </XStack>
                  )}
                  <PostCard post={post} actions={actions} navigation={navigation} full horizontalPadding={16} onDeleted={leave} />
                  <TText fontFamily="Chirp-Heavy" fontSize={15} color={c.text} marginTop={4} marginBottom={12} marginLeft={4}>
                    Comments {comments.length ? `(${comments.length})` : ""}
                  </TText>
                </YStack>
              }
              renderItem={({ item }) => (
                <YStack marginBottom={16}>
                  <CommentRow cm={item.comment} />
                  {item.replies.map((r) => <CommentRow key={r.id} cm={r} reply />)}
                </YStack>
              )}
              ListEmptyComponent={
                <YStack alignItems="center" paddingVertical={24}>
                  <Feather name={post.comments_enabled ? "message-circle" : "message-square"} size={24} color={c.sub} />
                  <TText fontFamily="Chirp-Medium" fontSize={13} color={c.sub} marginTop={8} textAlign="center">
                    {post.comments_enabled ? "No comments yet. Start the conversation." : "The author turned off comments on this post."}
                  </TText>
                </YStack>
              }
            />

            {/* Composer */}
            {canComment ? (
              <YStack backgroundColor={c.cardBg} borderTopWidth={1} borderColor={c.divider} paddingHorizontal={12} paddingTop={8} paddingBottom={Platform.OS === "ios" ? 10 : 12}>
                {replyTo && (
                  <XStack alignItems="center" gap={8} marginBottom={6} paddingHorizontal={4}>
                    <Feather name="corner-up-left" size={12} color={GREEN} />
                    <TText flex={1} fontFamily="Chirp-Medium" fontSize={12} color={c.sub} numberOfLines={1}>
                      Replying to <TText fontFamily="Chirp-Bold" color={c.text}>{replyTo.author_name}</TText>
                    </TText>
                    <TouchableOpacity onPress={() => setReplyTo(null)}><Feather name="x" size={15} color={c.sub} /></TouchableOpacity>
                  </XStack>
                )}
                {!post.comments_enabled && (
                  <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} marginBottom={6} marginLeft={4}>Comments are off — only you can comment.</TText>
                )}
                <XStack alignItems="flex-end" gap={8}>
                  <YStack flex={1} backgroundColor={c.soft} borderRadius={22} paddingHorizontal={14} paddingVertical={Platform.OS === "ios" ? 10 : 4} minHeight={44} justifyContent="center">
                    <TextInput
                      ref={inputRef}
                      value={text}
                      onChangeText={setText}
                      placeholder={replyTo ? `Reply to ${replyTo.author_name.split(" ")[0]}…` : "Add a comment…"}
                      placeholderTextColor={c.sub}
                      multiline
                      maxLength={1500}
                      style={{ fontFamily: "Chirp-Regular", fontSize: 15, color: c.text, maxHeight: 110 }}
                    />
                  </YStack>
                  <TouchableOpacity onPress={send} disabled={!text.trim() || sending}>
                    <YStack width={44} height={44} borderRadius={22} backgroundColor={text.trim() ? GREEN : c.divider} justifyContent="center" alignItems="center">{(!!text.trim()) && <GradientFill radius={22} />}
                      {sending ? <ActivityIndicator size="small" color="#FFF" /> : <Feather name="send" size={18} color="#FFF" />}
                    </YStack>
                  </TouchableOpacity>
                </XStack>
              </YStack>
            ) : (
              <XStack backgroundColor={c.cardBg} borderTopWidth={1} borderColor={c.divider} padding={14} justifyContent="center" alignItems="center" gap={8}>
                <Feather name="lock" size={13} color={c.sub} />
                <TText fontFamily="Chirp-Medium" fontSize={12} color={c.sub}>Comments are turned off for this post</TText>
              </XStack>
            )}
          </KeyboardAvoidingView>
        )}
      </SafeAreaView>
      {actions.sheets}
    </YStack>
  );
};

export default PostDetailScreen;
