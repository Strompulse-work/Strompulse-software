// src/components/TabSafeArea.tsx — safe area for the tab pages: keeps clear of the notch at the top, but lets
// the page run to the very bottom of the screen so it shows through behind the floating tab bar.
import React from "react";
import { Platform, SafeAreaView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const TabSafeArea = ({ children }: { children: React.ReactNode }) => {
  const insets = useSafeAreaInsets();
  if (Platform.OS !== "ios") return <SafeAreaView style={{ flex: 1 }}>{children}</SafeAreaView>;
  return <View style={{ flex: 1, paddingTop: insets.top }}>{children}</View>;
};

export default TabSafeArea;
