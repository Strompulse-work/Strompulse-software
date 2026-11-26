// src/components/community/MediaViewer.tsx — full-screen photos (swipe) and video player
// Video playback needs expo-video:  npx expo install expo-video
import React, { useEffect, useState } from "react";
import { Modal, ScrollView, Image, Dimensions, TouchableOpacity, StatusBar, Platform, ActivityIndicator } from "react-native";
import { XStack, YStack, Text as TText } from "tamagui";
import { Feather } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import { PostMedia } from "../../utils/communities";

const VideoPlayer = ({ url }: { url: string }) => {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  const { width, height } = Dimensions.get("window");
  return (
    <VideoView
      player={player}
      style={{ width, height: height * 0.8 }}
      nativeControls
      allowsFullscreen
      contentFit="contain"
    />
  );
};

const MediaViewer = ({ media, startIndex = 0, visible, onClose }: { media: PostMedia[]; startIndex?: number; visible: boolean; onClose: () => void }) => {
  const { width, height } = Dimensions.get("window");
  const [index, setIndex] = useState(startIndex);
  const [loading, setLoading] = useState<Record<number, boolean>>({});
  useEffect(() => { if (visible) setIndex(startIndex); }, [visible, startIndex]);

  return (
    <Modal visible={visible} animationType="fade" transparent={false} onRequestClose={onClose} statusBarTranslucent>
      <StatusBar barStyle="light-content" backgroundColor="#000" />
      <YStack flex={1} backgroundColor="#000" justifyContent="center">
        {visible && (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: startIndex * width, y: 0 }}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          >
            {media.map((m, i) => (
              <YStack key={m.url} width={width} height={height} justifyContent="center" alignItems="center">
                {m.type === "video" ? (
                  i === index ? <VideoPlayer url={m.url} /> : <Feather name="play-circle" size={54} color="#FFF" />
                ) : (
                  <>
                    <Image
                      source={{ uri: m.url }}
                      style={{ width, height: height * 0.85 }}
                      resizeMode="contain"
                      onLoadStart={() => setLoading((l) => ({ ...l, [i]: true }))}
                      onLoadEnd={() => setLoading((l) => ({ ...l, [i]: false }))}
                    />
                    {loading[i] && <ActivityIndicator color="#FFF" style={{ position: "absolute" }} />}
                  </>
                )}
              </YStack>
            ))}
          </ScrollView>
        )}

        <XStack position="absolute" top={Platform.OS === "ios" ? 54 : 30} left={16} right={16} justifyContent="space-between" alignItems="center">
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <YStack width={38} height={38} borderRadius={19} backgroundColor="rgba(255,255,255,0.15)" justifyContent="center" alignItems="center">
              <Feather name="x" size={20} color="#FFF" />
            </YStack>
          </TouchableOpacity>
          {media.length > 1 && (
            <YStack backgroundColor="rgba(255,255,255,0.15)" paddingHorizontal={12} paddingVertical={5} borderRadius={12}>
              <TText fontFamily="Chirp-Bold" fontSize={12} color="#FFF">{index + 1} / {media.length}</TText>
            </YStack>
          )}
        </XStack>
      </YStack>
    </Modal>
  );
};

export default MediaViewer;
