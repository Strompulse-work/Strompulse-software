// src/components/chat/ChatBits.tsx — pieces of a chat bubble: voice note player, photo / video,
// and the quoted message shown on a reply.
import React, { useEffect } from "react";
import { TouchableOpacity, Image, Dimensions } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { ExpoAudio, useVoicePlayer } from "../../utils/audio";
import { MessageMedia, ReplyRef, formatSeconds, avatarColor } from "../../utils/chat";

const BUBBLE_MEDIA_W = Math.min(260, Math.round(Dimensions.get("window").width * 0.66));

/** Voice note: play / pause, progress and length. */
export const VoiceBubble = ({ media, mine, textColor, subColor, onLongPress }: { media: MessageMedia; mine: boolean; textColor: string; subColor: string; onLongPress?: (e: any) => void }) => {
  const { player, status } = useVoicePlayer(media.url);
  const duration = status?.duration || media.duration || 0;
  const position = status?.currentTime || 0;
  const playing = !!status?.playing;
  const progress = duration ? Math.min(1, position / duration) : 0;

  // back to the start when it ends, so it can be played again
  useEffect(() => {
    if (status?.didJustFinish && player) { player.pause(); player.seekTo(0); }
  }, [status?.didJustFinish]);

  // This build doesn't have audio yet
  if (!player) {
    return (
      <XStack alignItems="center" gap={8} minWidth={190} paddingVertical={4}>
        <Feather name="mic" size={16} color={subColor} />
        <TText fontFamily="Chirp-Medium" fontSize={12.5} color={textColor} flexShrink={1}>Voice message{media.duration ? ` · ${formatSeconds(media.duration)}` : ""} — update Strompulse to play it</TText>
      </XStack>
    );
  }

  const toggle = async () => {
    if (playing) { player.pause(); return; }
    await ExpoAudio?.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    if (duration && position >= duration - 0.2) player.seekTo(0);
    player.play();
  };

  const accent = mine ? "#FFFFFF" : "#10BE7E";
  return (
    <XStack alignItems="center" gap={10} minWidth={200} paddingVertical={2}>
      <TouchableOpacity onPress={toggle} onLongPress={onLongPress} delayLongPress={300} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <YStack width={38} height={38} borderRadius={19} backgroundColor={mine ? "rgba(255,255,255,0.22)" : "rgba(16,190,126,0.14)"} justifyContent="center" alignItems="center">
          <Feather name={playing ? "pause" : "play"} size={17} color={accent} style={playing ? undefined : { marginLeft: 2 }} />
        </YStack>
      </TouchableOpacity>
      <YStack flex={1} gap={5}>
        <YStack height={4} borderRadius={2} backgroundColor={mine ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.1)"} overflow="hidden">
          <YStack height={4} width={`${Math.round(progress * 100)}%`} backgroundColor={accent} />
        </YStack>
        <XStack alignItems="center" gap={5}>
          <Feather name="mic" size={11} color={subColor} />
          <TText fontFamily="Chirp-Medium" fontSize={11} color={subColor}>
            {playing || position > 0 ? formatSeconds(position) : formatSeconds(duration)}
          </TText>
        </XStack>
      </YStack>
    </XStack>
  );
};

/** Photo or video in a bubble — tap to open full screen. */
export const MediaBubble = ({ media, onOpen, uploading, onLongPress }: { media: MessageMedia; onOpen: () => void; uploading?: boolean; onLongPress?: (e: any) => void }) => {
  const ratio = media.width && media.height ? Math.min(Math.max(media.height / media.width, 0.6), 1.35) : media.type === "video" ? 0.6 : 0.85;
  const w = BUBBLE_MEDIA_W;
  const h = Math.round(w * ratio);
  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onOpen} onLongPress={onLongPress} delayLongPress={300} disabled={uploading}>
      <YStack width={w} height={h} borderRadius={12} overflow="hidden" backgroundColor="#0E110F" marginBottom={2}>
        {media.type === "image" ? (
          <Image source={{ uri: media.url }} style={{ width: w, height: h }} resizeMode="cover" />
        ) : (
          <YStack flex={1} justifyContent="center" alignItems="center">
            <YStack width={50} height={50} borderRadius={25} backgroundColor="rgba(255,255,255,0.2)" justifyContent="center" alignItems="center">
              <Feather name="play" size={22} color="#FFF" style={{ marginLeft: 3 }} />
            </YStack>
            <XStack position="absolute" bottom={8} left={10} alignItems="center" gap={5}>
              <Feather name="video" size={12} color="#FFF" />
              {!!media.duration && <TText fontFamily="Chirp-Medium" fontSize={11} color="#FFF">{formatSeconds(media.duration)}</TText>}
            </XStack>
          </YStack>
        )}
        {uploading && (
          <YStack position="absolute" top={0} left={0} right={0} bottom={0} backgroundColor="rgba(0,0,0,0.35)" justifyContent="center" alignItems="center">
            <TText fontFamily="Chirp-Bold" fontSize={12} color="#FFF">Sending…</TText>
          </YStack>
        )}
      </YStack>
    </TouchableOpacity>
  );
};

/** The quoted message on top of a reply. */
export const ReplyQuote = ({ reply, mine, meId, textColor }: { reply: ReplyRef; mine: boolean; meId: string | null; textColor: string }) => {
  const name = reply.sender_id === meId ? "You" : reply.sender_name;
  const bar = reply.sender_id === meId ? "#10BE7E" : avatarColor(reply.sender_name);
  return (
    <XStack borderRadius={10} overflow="hidden" backgroundColor={mine ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.05)"} marginBottom={6}>
      <YStack width={4} backgroundColor={mine ? "#FFFFFF" : bar} />
      <YStack paddingHorizontal={9} paddingVertical={6} flexShrink={1}>
        <TText fontFamily="Chirp-Bold" fontSize={11.5} color={mine ? "#FFFFFF" : bar} numberOfLines={1}>{name}</TText>
        <TText fontFamily="Chirp-Regular" fontSize={12.5} color={textColor} opacity={0.85} numberOfLines={2}>{reply.preview}</TText>
      </YStack>
    </XStack>
  );
};
