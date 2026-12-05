// src/screens/NewChatScreen.tsx — start a 1-to-1, community or new group chat (route: "NewChatScreen")
// Params (optional): { addToConversationId } → pick people to add to an existing group chat
import React, { useEffect, useMemo, useState } from "react";
import {
  StatusBar, SafeAreaView, Platform, ScrollView, TouchableOpacity, TextInput, ActivityIndicator,
  Alert, Modal, KeyboardAvoidingView, Share,
} from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { GXStack, GYStack } from "../components/GreenGradient";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import {
  ChatSuggestion, getChatSuggestions, getChatCommunities, openDirectChat, openDirectChatByPhone,
  openCommunityChat, createGroupChat, addChatMembers, chatErrorMessage, avatarColor, CHAT_EMOJIS, notifyChatChanged,
} from "../utils/chat";
import { SafetyGroup } from "../utils/safetyGroups";

const digits = (s: string) => s.replace(/\D/g, "");

const NewChatScreen = ({ navigation, route }: any) => {
  const { theme, isDarkMode } = useTheme();
  const pageBg = isDarkMode ? "#0E110F" : theme.pageBg;
  const cardBg = isDarkMode ? "#171C19" : "#FFFFFF";
  const divider = isDarkMode ? "#252C28" : theme.divider;
  const soft = isDarkMode ? "#1F2622" : theme.soft;

  const addToConversationId: string | undefined = route.params?.addToConversationId;
  const existingMemberIds: string[] = route.params?.existingMemberIds || [];

  const [loading, setLoading] = useState(true);
  const [people, setPeople] = useState<ChatSuggestion[]>([]);
  const [communities, setCommunities] = useState<SafetyGroup[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // id of the row being opened

  // group mode
  const [groupMode, setGroupMode] = useState(!!addToConversationId);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [nameModal, setNameModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupEmoji, setGroupEmoji] = useState(CHAT_EMOJIS[0]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    (async () => {
      const [p, c] = await Promise.all([getChatSuggestions(), getChatCommunities()]);
      setPeople(p.filter((x) => !existingMemberIds.includes(x.user_id)));
      setCommunities(c);
      setLoading(false);
    })();
  }, []);

  const q = query.trim().toLowerCase();
  const filteredPeople = useMemo(
    () => (q ? people.filter((p) => p.name.toLowerCase().includes(q) || digits(p.phone || "").includes(digits(q) || "@@")) : people),
    [people, q]
  );
  const filteredCommunities = useMemo(
    () => (q ? communities.filter((c) => c.name.toLowerCase().includes(q)) : communities),
    [communities, q]
  );
  const typedNumber = digits(query).length >= 10 ? query.trim() : null;

  const goToChat = (conversationId: string, title?: string) => {
    notifyChatChanged();
    navigation.replace("ChatScreen", { conversationId, title });
  };

  const openPerson = async (p: ChatSuggestion) => {
    if (groupMode) {
      setSelected((prev) => {
        const next = new Set(prev);
        next.has(p.user_id) ? next.delete(p.user_id) : next.add(p.user_id);
        return next;
      });
      return;
    }
    setBusy(p.user_id);
    try {
      goToChat(await openDirectChat(p.user_id), p.name);
    } catch (e) {
      Alert.alert("Couldn't open chat", chatErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const openNumber = async () => {
    if (!typedNumber) return;
    setBusy("number");
    try {
      goToChat(await openDirectChatByPhone(typedNumber));
    } catch (e: any) {
      if (/not_on_strompulse/.test(String(e?.message))) {
        Alert.alert("Not on StromPulse yet", `${typedNumber} isn't on StromPulse, or hasn't verified their phone number. Invite them?`, [
          { text: "Cancel", style: "cancel" },
          {
            text: "Invite",
            onPress: () => Share.share({ message: "Join me on StromPulse — live power updates, journey sharing and SOS for Ibadan. Download it at strompulse.com" }).catch(() => {}),
          },
        ]);
      } else {
        Alert.alert("Couldn't open chat", chatErrorMessage(e));
      }
    } finally {
      setBusy(null);
    }
  };

  const openCommunity = async (g: SafetyGroup) => {
    setBusy(g.id);
    try {
      goToChat(await openCommunityChat(g.id), g.name);
    } catch (e) {
      Alert.alert("Couldn't open chat", chatErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const onNext = async () => {
    if (selected.size === 0) return;
    if (addToConversationId) {
      setCreating(true);
      try {
        await addChatMembers(addToConversationId, [...selected]);
        notifyChatChanged();
        navigation.goBack();
      } catch (e) {
        Alert.alert("Couldn't add people", chatErrorMessage(e));
      } finally {
        setCreating(false);
      }
      return;
    }
    setNameModal(true);
  };

  const onCreateGroup = async () => {
    if (!groupName.trim()) { Alert.alert("Name required", "Give your group a name, e.g. Weekend Plans."); return; }
    setCreating(true);
    try {
      const id = await createGroupChat(groupName.trim(), groupEmoji, [...selected]);
      setNameModal(false);
      goToChat(id, groupName.trim());
    } catch (e) {
      Alert.alert("Couldn't create group", chatErrorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  const SectionLabel = ({ children }: any) => (
    <TText fontFamily="Chirp-Bold" fontSize={11} color={theme.textSecondary} letterSpacing={1.5} marginBottom={10} marginLeft={4} marginTop={6}>{children}</TText>
  );

  return (
    <YStack flex={1} backgroundColor={pageBg}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} />
      <SafeAreaView style={{ flex: 1 }}>
        <XStack alignItems="center" paddingHorizontal={20} paddingTop={Platform.OS === "android" ? 20 : 10} paddingBottom={14}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: cardBg, borderRadius: 12, borderWidth: 1, borderColor: divider }}>
            <Feather name="chevron-left" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <YStack marginLeft={14} flex={1}>
            <TText fontFamily="Chirp-Heavy" fontSize={20} color={theme.textPrimary}>
              {addToConversationId ? "Add people" : groupMode ? "New group" : "New chat"}
            </TText>
            <TText fontFamily="Chirp-Medium" fontSize={10} color={theme.textSecondary} letterSpacing={1} marginTop={1}>
              {groupMode ? `${selected.size} SELECTED` : "PEOPLE YOU KNOW ON STROMPULSE"}
            </TText>
          </YStack>
          {groupMode && !addToConversationId && (
            <TouchableOpacity onPress={() => { setGroupMode(false); setSelected(new Set()); }}>
              <TText fontFamily="Chirp-Bold" fontSize={13} color={theme.textSecondary}>Cancel</TText>
            </TouchableOpacity>
          )}
        </XStack>

        <XStack marginHorizontal={20} marginBottom={12} backgroundColor={cardBg} borderRadius={16} borderWidth={1} borderColor={divider} paddingHorizontal={14} height={48} alignItems="center">
          <Feather name="search" size={16} color={theme.textSecondary} />
          <TextInput
            style={{ flex: 1, marginLeft: 10, fontFamily: "Chirp-Medium", fontSize: 14, color: theme.textPrimary }}
            placeholder={groupMode ? "Search people" : "Search, or type a phone number"}
            placeholderTextColor={theme.textSecondary}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
          {query.length > 0 && <TouchableOpacity onPress={() => setQuery("")}><Feather name="x" size={16} color={theme.textSecondary} /></TouchableOpacity>}
        </XStack>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: groupMode ? 120 : 40 }}>
          {/* Chat with a typed number */}
          {!groupMode && typedNumber && (
            <TouchableOpacity onPress={openNumber} disabled={busy === "number"}>
              <XStack backgroundColor={cardBg} borderRadius={18} borderWidth={1.5} borderColor="#10BE7E" padding={14} alignItems="center" marginBottom={14}>
                <YStack width={42} height={42} borderRadius={21} backgroundColor={isDarkMode ? "rgba(16,190,126,0.15)" : "#ECFDF5"} justifyContent="center" alignItems="center" marginRight={12}>
                  <Feather name="phone" size={18} color="#10BE7E" />
                </YStack>
                <YStack flex={1}>
                  <TText fontFamily="Chirp-Heavy" fontSize={14} color={theme.textPrimary}>Chat with {typedNumber}</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary}>Works if they're on StromPulse</TText>
                </YStack>
                {busy === "number" ? <ActivityIndicator color="#10BE7E" /> : <Feather name="arrow-right" size={18} color="#10BE7E" />}
              </XStack>
            </TouchableOpacity>
          )}

          {/* New group */}
          {!groupMode && (
            <TouchableOpacity onPress={() => setGroupMode(true)}>
              <XStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} padding={14} alignItems="center" marginBottom={18}>
                <YStack width={42} height={42} borderRadius={21} backgroundColor="#10BE7E" justifyContent="center" alignItems="center" marginRight={12}>
                  <Feather name="users" size={18} color="#FFF" />
                </YStack>
                <YStack flex={1}>
                  <TText fontFamily="Chirp-Heavy" fontSize={14} color={theme.textPrimary}>New group chat</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary}>Pick people and give the group a name</TText>
                </YStack>
                <Feather name="chevron-right" size={18} color={theme.textSecondary} />
              </XStack>
            </TouchableOpacity>
          )}

          {loading ? (
            <YStack paddingVertical={40} alignItems="center"><ActivityIndicator color="#10BE7E" /></YStack>
          ) : (
            <>
              {/* Communities */}
              {!groupMode && filteredCommunities.length > 0 && (
                <>
                  <SectionLabel>COMMUNITY CHATS</SectionLabel>
                  <YStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} overflow="hidden" marginBottom={18}>
                    {filteredCommunities.map((g, i) => (
                      <TouchableOpacity key={g.id} onPress={() => openCommunity(g)} disabled={busy === g.id}>
                        <XStack alignItems="center" padding={12} borderTopWidth={i === 0 ? 0 : 1} borderColor={divider}>
                          <YStack width={40} height={40} borderRadius={20} backgroundColor={isDarkMode ? "rgba(16,190,126,0.12)" : "#ECFDF5"} justifyContent="center" alignItems="center" marginRight={12}>
                            <TText fontSize={18}>{g.emoji || "👥"}</TText>
                          </YStack>
                          <YStack flex={1}>
                            <TText fontFamily="Chirp-Bold" fontSize={14} color={theme.textPrimary}>{g.name}</TText>
                            <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary}>{g.members.length + 1} people · everyone in the community</TText>
                          </YStack>
                          {busy === g.id ? <ActivityIndicator color="#10BE7E" /> : <Feather name="message-circle" size={17} color="#10BE7E" />}
                        </XStack>
                      </TouchableOpacity>
                    ))}
                  </YStack>
                </>
              )}

              {/* People */}
              <SectionLabel>PEOPLE ON STROMPULSE ({filteredPeople.length})</SectionLabel>
              {filteredPeople.length === 0 ? (
                <YStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} borderStyle="dashed" padding={18} alignItems="center">
                  <TText fontFamily="Chirp-Heavy" fontSize={14} color={theme.textPrimary} marginBottom={4}>{q ? "No one matches" : "No one here yet"}</TText>
                  <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} textAlign="center" lineHeight={18}>
                    Your emergency contacts, community members and people you've shared alerts with appear here once they're on StromPulse.{!groupMode ? " You can also type any phone number above." : ""}
                  </TText>
                </YStack>
              ) : (
                <YStack backgroundColor={cardBg} borderRadius={18} borderWidth={1} borderColor={divider} overflow="hidden">
                  {filteredPeople.map((p, i) => {
                    const on = selected.has(p.user_id);
                    return (
                      <TouchableOpacity key={p.user_id} onPress={() => openPerson(p)} disabled={busy === p.user_id}>
                        <XStack alignItems="center" padding={12} borderTopWidth={i === 0 ? 0 : 1} borderColor={divider}>
                          <YStack width={40} height={40} borderRadius={20} backgroundColor={avatarColor(p.name)} justifyContent="center" alignItems="center" marginRight={12}>
                            <TText fontFamily="Chirp-Heavy" fontSize={15} color="#FFF">{p.name.charAt(0).toUpperCase()}</TText>
                          </YStack>
                          <YStack flex={1} paddingRight={8}>
                            <TText fontFamily="Chirp-Bold" fontSize={14} color={theme.textPrimary} numberOfLines={1}>{p.name}</TText>
                            <TText fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} numberOfLines={1}>{p.sources.slice(0, 2).join(" · ")}</TText>
                          </YStack>
                          {groupMode ? (
                            <YStack width={24} height={24} borderRadius={12} borderWidth={2} borderColor={on ? "#10BE7E" : divider} backgroundColor={on ? "#10BE7E" : "transparent"} justifyContent="center" alignItems="center">
                              {on && <Feather name="check" size={13} color="#FFF" />}
                            </YStack>
                          ) : busy === p.user_id ? (
                            <ActivityIndicator color="#10BE7E" />
                          ) : (
                            <Feather name="message-circle" size={17} color="#10BE7E" />
                          )}
                        </XStack>
                      </TouchableOpacity>
                    );
                  })}
                </YStack>
              )}

              {!groupMode && (
                <XStack backgroundColor={soft} borderRadius={14} padding={12} gap={8} marginTop={18}>
                  <Feather name="lock" size={13} color={theme.textSecondary} style={{ marginTop: 2 }} />
                  <TText flex={1} fontFamily="Chirp-Medium" fontSize={11} color={theme.textSecondary} lineHeight={16}>
                    Only the people in a chat can read its messages.
                  </TText>
                </XStack>
              )}
            </>
          )}
        </ScrollView>

        {/* Group: continue button */}
        {groupMode && (
          <YStack position="absolute" left={20} right={20} bottom={Platform.OS === "ios" ? 40 : 24}>
            <TouchableOpacity onPress={onNext} disabled={selected.size === 0 || creating} activeOpacity={0.85}>
              <XStack backgroundColor={selected.size === 0 ? (isDarkMode ? "#252C28" : "#CBD5E1") : "#10BE7E"} borderRadius={20} paddingVertical={16} justifyContent="center" alignItems="center" gap={8}>
                {creating ? <ActivityIndicator color="#FFF" /> : (
                  <>
                    <TText fontFamily="Chirp-Bold" fontSize={15} color="#FFF">
                      {addToConversationId ? `Add ${selected.size || ""} ${selected.size === 1 ? "person" : "people"}` : `Next${selected.size ? ` (${selected.size})` : ""}`}
                    </TText>
                    <Feather name="arrow-right" size={16} color="#FFF" />
                  </>
                )}
              </XStack>
            </TouchableOpacity>
          </YStack>
        )}
      </SafeAreaView>

      {/* Name the new group */}
      <Modal visible={nameModal} transparent animationType="fade" onRequestClose={() => setNameModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <YStack flex={1} backgroundColor="rgba(0,0,0,0.45)" justifyContent="center" paddingHorizontal={24}>
            <YStack backgroundColor={cardBg} borderRadius={24} padding={20}>
              <TText fontFamily="Chirp-Heavy" fontSize={18} color={theme.textPrimary} marginBottom={4}>Name your group</TText>
              <TText fontFamily="Chirp-Medium" fontSize={12} color={theme.textSecondary} marginBottom={14}>{selected.size} {selected.size === 1 ? "person" : "people"} + you</TText>
              <XStack backgroundColor={soft} borderRadius={14} paddingHorizontal={12} height={50} alignItems="center" marginBottom={12}>
                <TText fontSize={20} marginRight={8}>{groupEmoji}</TText>
                <TextInput
                  style={{ flex: 1, fontFamily: "Chirp-Medium", fontSize: 15, color: theme.textPrimary }}
                  placeholder="e.g. Weekend Plans"
                  placeholderTextColor={theme.textSecondary}
                  value={groupName}
                  onChangeText={setGroupName}
                  maxLength={60}
                  autoFocus
                />
              </XStack>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
                {CHAT_EMOJIS.map((e) => (
                  <TouchableOpacity key={e} onPress={() => setGroupEmoji(e)}>
                    <YStack width={40} height={40} borderRadius={20} justifyContent="center" alignItems="center" backgroundColor={groupEmoji === e ? "rgba(16,190,126,0.15)" : soft} borderWidth={1} borderColor={groupEmoji === e ? "#10BE7E" : "transparent"}>
                      <TText fontSize={18}>{e}</TText>
                    </YStack>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <XStack gap={10}>
                <TouchableOpacity style={{ flex: 1 }} onPress={() => setNameModal(false)}>
                  <YStack borderRadius={16} borderWidth={1} borderColor={divider} paddingVertical={13} alignItems="center">
                    <TText fontFamily="Chirp-Bold" fontSize={14} color={theme.textPrimary}>Back</TText>
                  </YStack>
                </TouchableOpacity>
                <TouchableOpacity style={{ flex: 1 }} onPress={onCreateGroup} disabled={creating}>
                  <GYStack borderRadius={16} backgroundColor="#10BE7E" paddingVertical={13} alignItems="center">
                    {creating ? <ActivityIndicator color="#FFF" /> : <TText fontFamily="Chirp-Bold" fontSize={14} color="#FFF">Create group</TText>}
                  </GYStack>
                </TouchableOpacity>
              </XStack>
            </YStack>
          </YStack>
        </KeyboardAvoidingView>
      </Modal>
    </YStack>
  );
};

export default NewChatScreen;