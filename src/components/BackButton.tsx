// src/components/BackButton.tsx — the one back button used at the top left of every screen.
// Same icon, size and tap area everywhere; the icon follows light and dark mode.
import React from "react";
import { StyleProp, TouchableOpacity, ViewStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFresh } from "../theme/fresh";

export const BackButton = ({ onPress, color, style }: {
  onPress: () => void;
  /** Only for screens whose header isn't the normal page colour */
  color?: string;
  style?: StyleProp<ViewStyle>;
}) => {
  const T = useFresh();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={[{ width: 40, height: 40, justifyContent: "center", alignItems: "center" }, style]}
    >
      <Feather name="chevron-left" size={24} color={color || T.ink} />
    </TouchableOpacity>
  );
};
