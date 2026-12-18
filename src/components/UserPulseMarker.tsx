// src/components/UserPulseMarker.tsx — the user's own position on a map: a green dot with a rotating
// radar sweep and expanding rings for the first 5 seconds after the screen opens (the map's own
// location dot stays after that).
// Drop it inside any <MapView>:  <UserPulseMarker coordinate={{ latitude, longitude }} />
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
import { Marker } from "react-native-maps";

const GREEN = "#10BE7E";
const SIZE = 96;

const UserPulseMarker = ({ coordinate, durationMs = 5000, color = GREEN, playKey }: { coordinate: { latitude: number; longitude: number } | null | undefined; durationMs?: number; color?: string; playKey?: any }) => {
  const spin = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const [animating, setAnimating] = useState(true);
  // Android markers only redraw while tracksViewChanges is on — keep it on during the animation only
  const [tracks, setTracks] = useState(true);

  useEffect(() => {
    setAnimating(true);
    setTracks(true);
    spin.setValue(0);
    ring.setValue(0);
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: true }));
    const b = Animated.loop(Animated.timing(ring, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    a.start();
    b.start();
    const t = setTimeout(() => {
      a.stop();
      b.stop();
      setAnimating(false);
      setTimeout(() => setTracks(false), 300);
    }, durationMs);
    return () => { clearTimeout(t); a.stop(); b.stop(); };
  }, [playKey]);

  // After 5 s only the map's own location dot stays
  if (!animating && !tracks) return null;
  if (!coordinate || typeof coordinate.latitude !== "number" || typeof coordinate.longitude !== "number") return null;

  return (
    <Marker coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={tracks} zIndex={999}>
      <View style={{ width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" }}>
        {animating && (
          <>
            {/* expanding ring */}
            <Animated.View
              style={{
                position: "absolute", width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2, borderColor: color,
                opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
                transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }) }],
              }}
            />
            {/* rotating radar sweep */}
            <Animated.View
              style={{
                position: "absolute", width: SIZE * 0.72, height: SIZE * 0.72, borderRadius: SIZE * 0.36,
                borderWidth: 3, borderColor: "transparent", borderTopColor: color, borderRightColor: `${color}88`,
                transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
              }}
            />
            <View style={{ position: "absolute", width: SIZE * 0.72, height: SIZE * 0.72, borderRadius: SIZE * 0.36, backgroundColor: `${color}1F` }} />
          </>
        )}
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color, borderWidth: 3, borderColor: "#FFFFFF", shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 4 }} />
      </View>
    </Marker>
  );
};

export default UserPulseMarker;
