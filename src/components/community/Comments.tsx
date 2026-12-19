// src/components/community/Comments.tsx — comments and replies, live. The same on a person's post
// (PostDetailScreen) and on a Strompulse News story (NewsDetailScreen).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, TouchableOpacity, TextInput, ActivityIndicator, Alert } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { GradientFill } from "../GreenGradient";
import { PostComment, communityErrorMessage, looksAbusive, timeAgo } from "../../utils/communities";
import { useCColors, GREEN, Avatar } from "./ui";
import type { PostActions } from "./PostCard";
import type { ReportTarget } from "./ReportSheet";

export type Thread = { comment: PostComment; replies: PostComment[] };

type Options = {
  itemId: string;
  actions: PostActions;
  canComment: boolean;
  authorId?: string;            // gets an AUTHOR tag
  note?: string;                // small line above the box
  load: (id: string) => Promise<PostComment[]>;
  add: (id: string, body: string, parentId?: string | null) => Promise<unknown>;
  remove: (commentId: string) => Promise<unknown>;
  subscribe: (id: string, onChange: () => void) => () => void;
  onCount: (n: number) => void; // how many comments there are now
  reportTarget: (cm: PostComment) => ReportTarget;
};

/** Everything a page needs: threads for its list, renderThread, the writing box and refresh. */
export function useComments(o: Options) {
  const c = useCColors();
  const { actions } = o;
  const [comments, setComments] = useState<PostComment[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const opts = useRef(o);
  opts.current = o;

  const refresh = useCallback(async () => {
    try {
      const list = await opts.current.load(o.itemId);
      setComments(list);
      opts.current.onCount(list.length);
    } catch {}
  }, [o.itemId]);

  useEffect(() => opts.current.subscribe(o.itemId, refresh), [o.itemId, refresh]);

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
    if (!body) return;
    if (looksAbusive(body)) { Alert.alert("Please edit your comment", "It contains words that aren't allowed in Strompulse communities."); return; }
    setSending(true);
    try {
      await o.add(o.itemId, body, replyTo?.id);
      setText("");
      setReplyTo(null);
      await refresh();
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
        ...(o.canComment ? [{ label: "Reply", icon: "corner-up-left", onPress: () => startReply(cm) }] : []),
        ...(!cm.is_mine ? [
          { label: `Message ${first}`, icon: "message-circle", onPress: () => actions.messageUser(cm.author_id, cm.author_name) },
          { label: "View profile", icon: "user", onPress: () => actions.openProfile(cm.author_id, cm.author_name) },
        ] : []),
        ...(cm.can_delete ? [{
          label: "Delete comment", icon: "trash-2", destructive: true,
          onPress: async () => {
            try { await o.remove(cm.id); await refresh(); } catch (e) { Alert.alert("Couldn't delete", communityErrorMessage(e)); }
          },
        }] : []),
        ...(!cm.is_mine ? [
          { label: "Report comment", icon: "flag", destructive: true, onPress: () => actions.report(o.reportTarget(cm)) },
          { label: `Block ${first}`, icon: "slash", destructive: true, onPress: () => actions.confirmBlock(cm.author_id, cm.author_name, refresh) },
        ] : []),
      ],
    });
  };

  const commentRow = ({ cm, reply }: { cm: PostComment; reply?: boolean }) => {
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
                {!!o.authorId && cm.author_id === o.authorId && (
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
            {o.canComment && (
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

  const renderThread = (t: Thread) => (
    <YStack key={t.comment.id} marginBottom={16}>
      {commentRow({ cm: t.comment })}
      {t.replies.map((r) => <React.Fragment key={r.id}>{commentRow({ cm: r, reply: true })}</React.Fragment>)}
    </YStack>
  );

  const composer = (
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
      {!!o.note && (
        <TText fontFamily="Chirp-Medium" fontSize={11} color={c.sub} marginBottom={6} marginLeft={4}>{o.note}</TText>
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
  );

  return { threads, count: comments.length, refresh, renderThread, composer, focus: () => inputRef.current?.focus() };
}
