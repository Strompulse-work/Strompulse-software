// src/components/chat/SwipeToReply.tsx — swipe a chat message to the right to reply; it slides back by itself
import React, { useRef } from "react";
import Swipeable, { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { YStack } from "tamagui";
import { Feather } from "@expo/vector-icons";

const SwipeToReply = ({ enabled, onReply, iconBg, iconColor, children }: {
  enabled: boolean; onReply: () => void; iconBg: string; iconColor: string; children: React.ReactNode;
}) => {
  const ref = useRef<SwipeableMethods>(null);
  return (
    <Swipeable
      ref={ref}
      friction={2}
      leftThreshold={48}
      overshootLeft={false}
      enabled={enabled}
      renderLeftActions={() => (
        <YStack width={52} justifyContent="center" alignItems="center">
          <YStack width={32} height={32} borderRadius={16} backgroundColor={iconBg as any} justifyContent="center" alignItems="center">
            <Feather name="corner-up-left" size={16} color={iconColor} />
          </YStack>
        </YStack>
      )}
      onSwipeableWillOpen={onReply}
      onSwipeableOpen={() => ref.current?.close()}
    >
      {children}
    </Swipeable>
  );
};

export default SwipeToReply;
