// src/components/UserPulseMarker.tsx — the user's own position on a map: a still green dot.
// Drop it inside any <MapView>:  <UserPulseMarker coordinate={{ latitude, longitude }} />
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Marker } from "./maps";

const UserPulseMarker = ({ coordinate, color = "#10BE7E" }: { coordinate: { latitude: number; longitude: number } | null | undefined; color?: string }) => {
  // Android only draws the marker while this is on, so leave it on just long enough for the first draw
  const [tracks, setTracks] = useState(true);
  const ready = !!coordinate && typeof coordinate.latitude === "number" && typeof coordinate.longitude === "number";
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setTracks(false), 800);
    return () => clearTimeout(t);
  }, [ready]);
  if (!ready) return null;
  return (
    <Marker coordinate={coordinate!} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={tracks} zIndex={999} pin={{ size: 20, color, border: 3 }}>
      <View style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color, borderWidth: 3, borderColor: "#FFFFFF" }} />
      </View>
    </Marker>
  );
};

export default UserPulseMarker;
