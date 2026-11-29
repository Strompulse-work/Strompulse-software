// Web-only stand-in for react-native-maps (native-only module).
// metro.config.js swaps this in when bundling for web so the app can be previewed in a browser.
// iOS/Android builds keep using the real react-native-maps.
import React from "react";
import { View, Text } from "react-native";

const MapView = React.forwardRef<View, any>(({ style, children }, ref) => (
  <View
    ref={ref}
    style={[{ backgroundColor: "#E2E8F0", alignItems: "center", justifyContent: "center", minHeight: 120 }, style]}
  >
    <Text style={{ color: "#64748B", fontSize: 13 }}>Map preview isn't available on web</Text>
  </View>
));

export const Marker = (_props: any) => null;
export const Circle = (_props: any) => null;
export const Polyline = (_props: any) => null;
export const Callout = (_props: any) => null;
export const PROVIDER_GOOGLE = "google";
export const PROVIDER_DEFAULT = undefined;

export default MapView;
