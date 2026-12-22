// src/utils/chat.ts
// Strompulse Chat — 1-to-1, community and group chats (Supabase, realtime).
// Database setup: chat_v1.sql + chat_v2.sql. Only members of a conversation can read or send in it.
// Messages disappear 48 hours after they are sent. Ticks: ✓ sent · ✓✓ delivered · blue ✓✓ read.
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";
import { getMyIdentity, phoneKey } from "./myIdentity";
import { CONTACTS_KEY, normalizePhone } from "./securityConfig";
import { loadGroups, SafetyGroup } from "./safetyGroups";

export type ChatKind = "direct" | "group" | "community";

export type ChatSummary = {
  id: string;
  kind: ChatKind;
  title: string;
  emoji: string | null;
  other_user_id: string | null;
  group_id: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_sender_id: string | null;
  last_sender_name: string | null;
  unread: number;
  muted: boolean;
  member_count: number;
  is_admin: boolean;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: "text" | "location" | "system" | "post";
  body: string | null;
  // post / news card · or, on text messages: a photo / video / voice note and/or the message it replies to
  meta?: ChatMeta | null;
  lat: number | null;
  lng: number | null;
  created_at: string;
  // when everyone else had read it (set by the database) — it disappears 1 hour later
  seen_at?: string | null;
  // emoji reactions: { userId: "❤️" } (see supabase/chat_reactions.sql)
  reactions?: Record<string, string> | null;
  // local-only states for messages still sending
  pending?: boolean;
  failed?: boolean;
};

export type ChatMember = { user_id: string; display_name: string; is_admin: boolean; is_creator?: boolean };

/** A community post (or a Strompulse News story, with news_id) shared into a chat. */
export type SharedPostMeta = {
  post_id: string;
  news_id?: string;
  title: string;
  excerpt?: string;
  image?: string | null;
  is_video?: boolean;
  community_name?: string;
  author_name?: string;
  category?: string;
  /** A city community shared to a chat (tapping it opens the community) */
  community_id?: string;
  member_count?: number;
  /** A Strompulse reel shared to a chat (tapping it opens Reels at that video) */
  reel_id?: string;
};

/** A photo, video or voice note sent in a chat (stored in the "chat-media" bucket). */
export type MessageMedia = { type: "image" | "video" | "voice"; url: string; width?: number; height?: number; duration?: number };

/** The message a reply quotes (swipe a message right to reply). */
export type ReplyRef = { id: string; sender_id: string; sender_name: string; preview: string };

export type ChatMeta = Partial<SharedPostMeta> & { media?: MessageMedia; reply?: ReplyRef };

export type Receipt = { user_id: string; last_read_at: string; last_delivered_at: string };
export type MessageStatus = "pending" | "failed" | "sent" | "delivered" | "read";

// Unread messages go after 48 hours; once read (double blue tick) they go 1 hour later
export const DISAPPEAR_HOURS = 48;
export const SEEN_DISAPPEAR_MINUTES = 60;
const disappearCutoff = () => new Date(Date.now() - DISAPPEAR_HOURS * 3600 * 1000).toISOString();

export type ChatSuggestion = {
  user_id: string;
  name: string;
  phone?: string;
  sources: string[]; // e.g. ["Emergency contact", "In Family"]
};

const CHATS_CACHE_KEY = "strompulse_chats_cache_v1";
export const CHAT_EMOJIS = ["💬", "👨‍👩‍👧", "🏠", "💼", "🎓", "⚽", "⛪", "🕌", "🎉", "❤️"];

// ---------- small event bus so every screen refreshes when a message arrives ----------
type Listener = (msg?: ChatMessage) => void;
const listeners = new Set<Listener>();
export const onChatChanged = (fn: Listener) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
export const notifyChatChanged = (msg?: ChatMessage) => listeners.forEach((fn) => { try { fn(msg); } catch {} });

// ---------- which conversation is open right now (no banner/push for it) ----------
let activeConversationId: string | null = null;
export const setActiveConversation = (id: string | null) => { activeConversationId = id; };
export const getActiveConversation = () => activeConversationId;

// ---------- identity ----------
let myUserIdMemo: string | null = null;
export async function getMyUserId(): Promise<string | null> {
  if (myUserIdMemo) return myUserIdMemo;
  const session = await ensureSupabaseSession();
  myUserIdMemo = session?.user?.id ?? null;
  return myUserIdMemo;
}
export const clearChatIdentity = () => { myUserIdMemo = null; };

/** Saves my display name so others see it in chats. Called once when the app starts. */
export async function syncMyChatProfile(displayName: string) {
  const me = await getMyUserId();
  if (!me || !displayName?.trim()) return;
  await supabase.from("chat_profiles").upsert({ user_id: me, display_name: displayName.trim(), updated_at: new Date().toISOString() });
}

// ---------- friendly errors ----------
export function chatErrorMessage(e: any): string {
  const msg = String(e?.message || e || "");
  if (/not_on_strompulse/.test(msg)) return "This number isn't on Strompulse yet, or hasn't verified their phone number.";
  if (/invalid_phone/.test(msg)) return "Enter a full phone number, e.g. 09060122891.";
  if (/cannot_chat_with_self/.test(msg)) return "That's your own number.";
  if (/not_a_member/.test(msg)) return "You're no longer in this community.";
  if (/leave_the_community/.test(msg)) return "Community chats follow the community. Leave the community to leave this chat.";
  if (/not_allowed/.test(msg)) return "Only the group admin can do that.";
  if (/title_required/.test(msg)) return "Give the group a name.";
  if (/members_required/.test(msg)) return "Add at least one person to the group.";
  if (/blocked/.test(msg)) return "You can't message this person.";
  if (/cannot_change_creator/.test(msg)) return "The group creator can't be removed or dismissed.";
  if (/use_leave/.test(msg)) return "Use \"Leave group\" to leave.";
  if (/function .* does not exist|relation .* does not exist|PGRST20[0-9]/i.test(msg)) return "Chat isn't set up yet. Run chat_v1.sql in Supabase.";
  if (/JWT|not_authenticated|row-level security/i.test(msg)) return "Your login needs refreshing. Sign out and sign back in.";
  return "Something went wrong. Check your internet connection and try again.";
}

// ---------- conversations ----------
export async function listChats(): Promise<{ chats: ChatSummary[]; offline: boolean }> {
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase.rpc("my_chats");
    if (error) throw error;
    const chats = (data || []) as ChatSummary[];
    markChatsDelivered();
    AsyncStorage.setItem(CHATS_CACHE_KEY, JSON.stringify({ userId: await getMyUserId(), chats })).catch(() => {});
    return { chats, offline: false };
  } catch {
    try {
      const cached = JSON.parse((await AsyncStorage.getItem(CHATS_CACHE_KEY)) || "null");
      if (cached && cached.userId === (await getMyUserId())) return { chats: cached.chats || [], offline: true };
    } catch {}
    return { chats: [], offline: true };
  }
}

export async function getUnreadTotal(): Promise<number> {
  try {
    const { data, error } = await supabase.rpc("chat_unread_total");
    if (error) throw error;
    return Number(data) || 0;
  } catch {
    return 0;
  }
}

const rpcId = async (fn: string, args: Record<string, any>): Promise<string> => {
  await ensureSupabaseSession();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as string;
};

export const openDirectChat = (userId: string) => rpcId("open_direct_chat", { p_user: userId });
/** Open (or start) my 1-to-1 chat with this person — e.g. "Message" on a journey someone shared with me. */
export async function messageUser(navigation: any, userId: string, name?: string) {
  try {
    const id = await openDirectChat(userId);
    navigation.navigate("ChatScreen", { conversationId: id, title: name, kind: "direct" });
  } catch (e) {
    const { Alert } = require("react-native");
    Alert.alert("Couldn't open chat", "Please check your connection and try again.");
  }
}
export const openDirectChatByPhone = (phone: string) => rpcId("open_direct_chat_by_phone", { p_phone: normalizePhone(phone) });
export const openCommunityChat = (groupId: string) => rpcId("open_community_chat", { p_group_id: groupId });
export const createGroupChat = (title: string, emoji: string, userIds: string[]) =>
  rpcId("create_group_chat", { p_title: title, p_emoji: emoji, p_user_ids: userIds });

export async function addChatMembers(conversationId: string, userIds: string[]) {
  const { error } = await supabase.rpc("add_chat_members", { p_conv: conversationId, p_user_ids: userIds });
  if (error) throw error;
}
export async function leaveChat(conversationId: string) {
  const { error } = await supabase.rpc("leave_chat", { p_conv: conversationId });
  if (error) throw error;
  notifyChatChanged();
}
export async function setChatMuted(conversationId: string, muted: boolean) {
  const { error } = await supabase.rpc("set_chat_muted", { p_conv: conversationId, p_muted: muted });
  if (error) throw error;
  notifyChatChanged();
}
export async function markChatRead(conversationId: string) {
  try {
    await supabase.rpc("mark_chat_read", { p_conv: conversationId });
  } catch {}
  notifyChatChanged();
}
export async function setChatAdmin(conversationId: string, userId: string, admin: boolean) {
  const { error } = await supabase.rpc("set_chat_admin", { p_conv: conversationId, p_user: userId, p_admin: admin });
  if (error) throw error;
  notifyChatChanged();
}
export async function removeChatMember(conversationId: string, userId: string) {
  const { error } = await supabase.rpc("remove_chat_member", { p_conv: conversationId, p_user: userId });
  if (error) throw error;
  notifyChatChanged();
}
export async function renameGroupChat(conversationId: string, title: string, emoji?: string) {
  const { error } = await supabase.rpc("rename_group_chat", { p_conv: conversationId, p_title: title, p_emoji: emoji || "" });
  if (error) throw error;
  notifyChatChanged();
}

// ---------- ticks ----------
let deliveredTimer: ReturnType<typeof setTimeout> | null = null;
/** Tells senders my phone has received their messages (grey ✓✓). Debounced. */
export function markChatsDelivered() {
  if (deliveredTimer) clearTimeout(deliveredTimer);
  deliveredTimer = setTimeout(() => {
    supabase.rpc("mark_chats_delivered").then(() => {}, () => {});
  }, 800);
}

export async function getReceipts(conversationId: string): Promise<Receipt[]> {
  try {
    const { data, error } = await supabase.rpc("chat_receipts", { p_conv: conversationId });
    if (error) throw error;
    return (data || []) as Receipt[];
  } catch {
    return [];
  }
}

/** The other members' read/delivered times change (ticks turn grey ✓✓ / blue). */
export function subscribeToReceipts(conversationId: string, onChange: (r: Receipt) => void) {
  const channel = supabase
    .channel(`chat-receipts-${conversationId}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "chat_members", filter: `conversation_id=eq.${conversationId}` },
      (payload) => {
        const n: any = payload.new;
        if (n?.user_id) onChange({ user_id: n.user_id, last_read_at: n.last_read_at, last_delivered_at: n.last_delivered_at });
      }
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Status of one of MY messages, given the other members' receipts. */
export function messageStatus(m: ChatMessage, receipts: Receipt[]): MessageStatus {
  if (m.pending) return "pending";
  if (m.failed) return "failed";
  if (!receipts.length) return "sent";
  const t = new Date(m.created_at).getTime();
  if (receipts.every((r) => new Date(r.last_read_at).getTime() >= t)) return "read";
  if (receipts.every((r) => new Date(r.last_delivered_at).getTime() >= t || new Date(r.last_read_at).getTime() >= t)) return "delivered";
  return "sent";
}

// ---------- typing… ----------
export type TypingPerson = { user_id: string; name: string };

/**
 * Live "typing…" for one conversation (Supabase Realtime broadcast — nothing is stored).
 * Call `typing()` on every keystroke; it is throttled. `onChange` gets who is typing right now.
 */
export function joinTypingChannel(conversationId: string, me: { user_id: string; name: string }, onChange: (people: TypingPerson[]) => void) {
  const active = new Map<string, { name: string; until: number }>();
  let lastSent = 0;
  let sweep: ReturnType<typeof setInterval> | null = null;

  const emit = () => {
    const now = Date.now();
    for (const [id, v] of active) if (v.until < now) active.delete(id);
    onChange([...active.entries()].map(([user_id, v]) => ({ user_id, name: v.name })));
  };

  const channel = supabase.channel(`typing:${conversationId}`, { config: { broadcast: { self: false } } });
  channel
    .on("broadcast", { event: "typing" }, ({ payload }: any) => {
      if (!payload?.user_id || payload.user_id === me.user_id) return;
      if (payload.typing) active.set(payload.user_id, { name: payload.name || "Someone", until: Date.now() + 4000 });
      else active.delete(payload.user_id);
      emit();
    })
    .subscribe();
  sweep = setInterval(emit, 1500);

  const send = (typing: boolean) =>
    channel.send({ type: "broadcast", event: "typing", payload: { user_id: me.user_id, name: me.name, typing } }).catch(() => {});

  return {
    typing: () => {
      const now = Date.now();
      if (now - lastSent > 2500) { lastSent = now; send(true); }
    },
    stopped: () => { if (lastSent) { lastSent = 0; send(false); } },
    leave: () => {
      if (sweep) clearInterval(sweep);
      if (lastSent) send(false);
      supabase.removeChannel(channel);
    },
  };
}

export async function getChatMembers(conversationId: string): Promise<ChatMember[]> {
  const { data, error } = await supabase.rpc("chat_members_of", { p_conv: conversationId });
  if (error) throw error;
  return (data || []) as ChatMember[];
}

/** One conversation's summary (title, kind, members count…). */
export async function getChatSummary(conversationId: string): Promise<ChatSummary | null> {
  const { chats } = await listChats();
  return chats.find((c) => c.id === conversationId) || null;
}

// ---------- messages ----------
/** Newest first. Pass `before` (an ISO time) to load older messages. */
export async function loadMessages(conversationId: string, before?: string, limit = 40): Promise<ChatMessage[]> {
  let q = supabase
    .from("chat_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .gt("created_at", disappearCutoff())
    .order("created_at", { ascending: false })
    .limit(limit);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []) as ChatMessage[];
}

/** Short text for a message: used in reply quotes ("📷 Photo", "🎤 Voice message 0:12"…). */
export function messagePreview(m: Pick<ChatMessage, "kind" | "body" | "meta">): string {
  const media = m.meta?.media;
  const caption = (m.body || "").trim();
  const isLabel = /^(📷|🎥|🎤)/.test(caption);
  if (media?.type === "image") return caption && !isLabel ? `📷 ${caption}` : "📷 Photo";
  if (media?.type === "video") return caption && !isLabel ? `🎥 ${caption}` : "🎥 Video";
  if (media?.type === "voice") return `🎤 Voice message${media.duration ? ` ${formatSeconds(media.duration)}` : ""}`;
  if (m.kind === "location") return `📍 ${caption || "Location"}`;
  if (m.kind === "post") return `🔗 ${m.meta?.title || caption || "Post"}`;
  return caption;
}

export const formatSeconds = (sec: number) => {
  const t = Math.max(0, Math.round(sec));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export async function sendTextMessage(conversationId: string, body: string, meta?: ChatMeta | null): Promise<ChatMessage> {
  const text = body.trim().slice(0, 2000);
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({ conversation_id: conversationId, kind: "text", body: text, ...(meta ? { meta } : {}) })
    .select()
    .single();
  if (error) throw error;
  return data as ChatMessage;
}

export async function sendLocationMessage(conversationId: string, lat: number, lng: number, place?: string): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({ conversation_id: conversationId, kind: "location", body: place || "My location", lat, lng })
    .select()
    .single();
  if (error) throw error;
  return data as ChatMessage;
}

/** Shares a community post into a chat (with an optional note sent just before it). */
export async function sendPostMessage(conversationId: string, meta: SharedPostMeta, note?: string): Promise<ChatMessage> {
  if (note?.trim()) await sendTextMessage(conversationId, note);
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({ conversation_id: conversationId, kind: "post", body: meta.title.slice(0, 300), meta })
    .select()
    .single();
  if (error) throw error;
  notifyChatChanged();
  return data as ChatMessage;
}

/** Hides anything older than 48 hours (the database deletes it every few minutes — see supabase/chat_48_hours.sql). */
export const isExpired = (m: ChatMessage, seenLocally?: number) => {
  if (new Date(m.created_at).getTime() < Date.now() - DISAPPEAR_HOURS * 3600 * 1000) return true;
  const seen = m.seen_at ? new Date(m.seen_at).getTime() : seenLocally;
  return !!seen && seen < Date.now() - SEEN_DISAPPEAR_MINUTES * 60 * 1000;
};

// ---------- people you can chat with ----------
/**
 * Everyone you've interacted with on Strompulse who is on the app:
 * emergency contacts, community members (and community creators),
 * people who sent you alerts and people you sent alerts to.
 */
export async function getChatSuggestions(): Promise<ChatSuggestion[]> {
  const me = await getMyIdentity();
  const byPhone = new Map<string, { name: string; phone: string; sources: Set<string> }>();
  const byUser = new Map<string, ChatSuggestion>();

  const addPhone = (name: string, phone: string, source: string) => {
    const k = phoneKey(phone);
    if (!k || k === me.phoneKey) return;
    const cur = byPhone.get(k);
    if (cur) cur.sources.add(source);
    else byPhone.set(k, { name: name || phone, phone: normalizePhone(phone), sources: new Set([source]) });
  };
  const addUser = (userId: string, name: string, source: string) => {
    if (!userId || userId === me.userId) return;
    const cur = byUser.get(userId);
    if (cur) { if (!cur.sources.includes(source)) cur.sources.push(source); }
    else byUser.set(userId, { user_id: userId, name: name || "Strompulse user", sources: [source] });
  };

  // 1) Contacts saved in the app
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(CONTACTS_KEY)) || "[]");
    for (const c of saved) if (c?.phone) addPhone(c.name, c.phone, c.isEmergency ? "Emergency contact" : "Contact");
  } catch {}

  // 2) Communities
  let groups: { mine: SafetyGroup[]; memberOf: SafetyGroup[] } = { mine: [], memberOf: [] };
  try { groups = await loadGroups(); } catch {}
  for (const g of [...groups.mine, ...groups.memberOf]) {
    for (const m of g.members || []) addPhone(m.name, m.phone, `In ${g.name}`);
  }
  for (const g of groups.memberOf) addUser(g.owner_id, g.owner_name || "Community creator", `Created ${g.name}`);

  // 3) Alerts (SOS, journeys, locations) — RLS only returns ones sent to me or by me
  try {
    const { data } = await supabase
      .from("alerts")
      .select("user_id, data, recipient_phones, type")
      .order("created_at", { ascending: false })
      .limit(150);
    for (const a of data || []) {
      const meta = (a as any).data || {};
      if ((a as any).user_id && (a as any).user_id !== me.userId) {
        addUser((a as any).user_id, meta.senderName || "", "Shared with you");
      } else if ((a as any).user_id === me.userId) {
        const phones: string[] = Array.isArray((a as any).recipient_phones) ? (a as any).recipient_phones : [];
        const names: string[] = Array.isArray(meta.recipientNames) ? meta.recipientNames : [];
        phones.forEach((p, i) => addPhone(names[i] || p, p, "You shared with them"));
      }
    }
  } catch {}

  // Which of those phone numbers are on Strompulse?
  const phones = [...byPhone.values()].map((p) => p.phone);
  if (phones.length) {
    try {
      const { data } = await supabase.rpc("chat_find_users", { p_phones: phones });
      for (const row of (data || []) as { phone_key: string; user_id: string; display_name: string }[]) {
        const local = byPhone.get(row.phone_key);
        if (!local) continue;
        const existing = byUser.get(row.user_id);
        // Prefer the name saved on this phone (how you know them)
        const name = local.name && local.name !== local.phone ? local.name : row.display_name;
        if (existing) {
          existing.name = name || existing.name;
          existing.phone = local.phone;
          local.sources.forEach((s) => { if (!existing.sources.includes(s)) existing.sources.push(s); });
        } else {
          byUser.set(row.user_id, { user_id: row.user_id, name, phone: local.phone, sources: [...local.sources] });
        }
      }
    } catch {}
  }

  return [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Communities you created or belong to (each has its own chat). */
export async function getChatCommunities(): Promise<SafetyGroup[]> {
  try {
    const { mine, memberOf } = await loadGroups();
    return [...mine, ...memberOf];
  } catch {
    return [];
  }
}

// ---------- realtime ----------
/** Every new message in any of my chats (RLS filters to mine). Returns an unsubscribe function. */
export function subscribeToAllMessages(onMessage: (m: ChatMessage) => void) {
  const channel = supabase
    .channel(`chat-all-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => {
      onMessage(payload.new as ChatMessage);
    })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Reacts to a message with an emoji; null takes my reaction back. Returns everyone's reactions. */
export async function reactToMessage(messageId: string, emoji: string | null): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc("react_to_message", { p_message: messageId, p_emoji: emoji });
  if (error) throw error;
  return (data || {}) as Record<string, string>;
}

/** Reactions added or removed in one conversation. Returns an unsubscribe function. */
export function subscribeToReactions(conversationId: string, onChange: (messageId: string, reactions: Record<string, string>) => void) {
  const channel = supabase
    .channel(`chat-reactions-${conversationId}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${conversationId}` },
      (payload) => {
        const n: any = payload.new;
        if (n?.id && n.reactions) onChange(n.id, n.reactions);
      }
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** New messages in one conversation. Returns an unsubscribe function. */
export function subscribeToConversation(conversationId: string, onMessage: (m: ChatMessage) => void) {
  const channel = supabase
    .channel(`chat-${conversationId}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${conversationId}` },
      (payload) => onMessage(payload.new as ChatMessage)
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Total unread chat messages; updates live. */
export function useChatUnreadTotal() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    const refresh = () => getUnreadTotal().then((n) => { if (alive) setCount(n); });
    refresh();
    const off = onChatChanged(refresh);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    return () => { alive = false; off(); sub.remove(); };
  }, []);
  return count;
}

// ---------- formatting ----------
export const chatTimeLabel = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (sameDay) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  const days = (now.getTime() - d.getTime()) / 86400000;
  if (days < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
};

export const chatDayLabel = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
};

const AVATAR_COLORS = ["#10BE7E", "#3B82F6", "#8B5CF6", "#F59E0B", "#EF4444", "#0EA5E9", "#EC4899"];
export const avatarColor = (seed: string) =>
  AVATAR_COLORS[Math.abs([...(seed || "?")].reduce((a, c) => a + c.charCodeAt(0), 0)) % AVATAR_COLORS.length];


// ---------- photos, videos & voice notes ----------
const CHAT_MEDIA_BUCKET = "chat-media";

/** Uploads a photo / video / voice note for a chat and returns what to put in the message. */
export async function uploadChatMedia(
  conversationId: string,
  a: { uri: string; type: "image" | "video" | "voice"; mimeType?: string | null; width?: number; height?: number; duration?: number | null },
): Promise<MessageMedia> {
  await ensureSupabaseSession();
  const me = await getMyUserId();
  if (!me) throw new Error("not_authenticated");
  const fromUri = a.uri.split("?")[0].split(".").pop()?.toLowerCase() || "";
  const ext = fromUri && fromUri.length <= 4 ? (fromUri === "jpeg" ? "jpg" : fromUri)
    : a.type === "voice" ? "m4a" : a.type === "video" ? "mp4" : "jpg";
  const mime = a.mimeType || (a.type === "voice" ? "audio/mp4" : a.type === "video" ? (ext === "mov" ? "video/quicktime" : "video/mp4") : ext === "png" ? "image/png" : "image/jpeg");
  const path = `${conversationId}/${me}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const bucket = supabase.storage.from(CHAT_MEDIA_BUCKET);
  const form = new FormData();
  form.append("file", { uri: a.uri, name: `upload.${ext}`, type: mime } as any);
  let { error } = await bucket.upload(path, form as any, { contentType: mime, upsert: false });
  if (error) {
    const buf = await (await fetch(a.uri)).arrayBuffer();
    ({ error } = await bucket.upload(path, buf, { contentType: mime, upsert: true }));
  }
  if (error) throw error;
  const dur = a.duration ? (a.duration > 1000 ? a.duration / 1000 : a.duration) : undefined;
  return {
    type: a.type,
    url: bucket.getPublicUrl(path).data.publicUrl,
    width: a.width || undefined,
    height: a.height || undefined,
    duration: dur ? Math.round(dur * 10) / 10 : undefined,
  };
}
