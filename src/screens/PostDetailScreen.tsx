// src/screens/PostDetailScreen.tsx — a post with its comments and replies (live)
// Params: { postId: string, post?: Post, justPosted?: boolean }
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, FlatList, TouchableOpacity, KeyboardAvoidingView, RefreshControl,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import {
  Post, getPost, loadComments, addComment, deleteComment, subscribeToComments, onPostChanged, emitPostChanged,
} from "../utils/communities";
import { useCColors, GREEN, EmptyState } from "../components/community/ui";
import PostCard, { usePostActions } from "../components/community/PostCard";
import { useComments } from "../components/community/Comments";
import { SkeletonDetail } from "../components/Skeleton";
import { BackButton } from "../components/BackButton";

const PostDetailScreen = ({ navigation, route }: any) => {
  const c = useCColors();
  const actions = usePostActions(navigation);
  const postId: string = route.params?.postId;

  const [post, setPost] = useState<Post | null>(route.params?.post || null);
  const [loading, setLoading] = useState(!route.params?.post);
  const [missing, setMissing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const leftRef = useRef(false);
  const leave = () => { if (!leftRef.current) { leftRef.current = true; navigation.goBack(); } };

  const canComment = !!post && (post.comments_enabled || post.is_mine);
  const section = useComments({
    itemId: postId,
    actions,
    canComment,
    authorId: post?.author_id,
    note: post && !post.comments_enabled ? "Comments are off — only you can comment." : undefined,
    load: loadComments,
    add: addComment,
    remove: deleteComment,
    subscribe: subscribeToComments,
    onCount: (n) => emitPostChanged(postId, { comment_count: n }),
    reportTarget: (cm) => ({ commentId: cm.id, postId, userId: cm.author_id, label: "comment" }),
  });

  const load = useCallback(async () => {
    try {
      const p = await getPost(postId);
      if (!p) { setMissing(true); return; }
      setPost(p);
      await section.refresh();
    } catch {
      if (!post) setMissing(true);
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => { load(); }, []);
  useEffect(() => onPostChanged((id, patch) => {
    if (id !== postId) return;
    if (patch === null) { leave(); return; }
    setPost((p) => (p ? { ...p, ...patch } : p));
  }), [postId]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <YStack flex={1} backgroundColor={c.pageBg}>
      <StatusBar barStyle={c.isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={16} paddingTop={Platform.OS === "android" ? 18 : 6} paddingBottom={10}>
          <BackButton onPress={() => navigation.goBack()} style={{ marginLeft: 4 }} />
          <YStack flex={1} marginHorizontal={12}>
            <TText fontFamily="Chirp-Heavy" fontSize={16} color={c.text}>Post</TText>
            {post?.community_tier === "city" && (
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
          <SkeletonDetail />
        ) : missing || !post ? (
          <EmptyState icon="file-minus" title="Post not available" body="It may have been deleted, hidden after reports, or posted by someone you blocked." action="Go back" onAction={() => navigation.goBack()} />
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
            <FlatList
              data={section.threads}
              keyExtractor={(t) => t.comment.id}
              keyboardShouldPersistTaps="handled"
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}
              ListHeaderComponent={
                <YStack>
                  {route.params?.justPosted && (
                    <XStack backgroundColor={c.greenSoft} borderRadius={14} padding={12} alignItems="center" gap={8} marginBottom={10}>
                      <Feather name="check-circle" size={16} color={GREEN} />
                      <TText fontFamily="Chirp-Bold" fontSize={12.5} color={GREEN} flex={1}>{post.community_tier === "city" ? `Posted in ${post.community_name}` : "Posted for everyone"}{post.tag === "alert" ? " — members are being notified." : "."}</TText>
                    </XStack>
                  )}
                  <PostCard post={post} actions={actions} navigation={navigation} full horizontalPadding={16} onDeleted={leave} />
                  <TText fontFamily="Chirp-Heavy" fontSize={15} color={c.text} marginTop={4} marginBottom={12} marginLeft={4}>
                    Comments {section.count ? `(${section.count})` : ""}
                  </TText>
                </YStack>
              }
              renderItem={({ item }) => section.renderThread(item)}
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
            {canComment ? section.composer : (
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
