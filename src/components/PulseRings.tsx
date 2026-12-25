// src/components/PulseRings.tsx — circular waves that blow out from behind an icon, for a few seconds.
//   <View>{icon}<PulseRings size={56} color="#10BE7E" playKey={focusCount} /></View>
// Changing playKey plays it again (e.g. every time a tab is opened).
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";

type Props = {
  size: number; // diameter of the icon circle the waves start from
  color: string;
  durationMs?: number; // how long the waves keep coming (default 5 s)
  rings?: number;
  spread?: number; // how far the waves grow, as a multiple of size
  playKey?: any;
};

const PulseRings = ({ size, color, durationMs = 5000, rings = 3, spread = 2.2, playKey }: Props) => {
  const values = useRef(Array.from({ length: rings }, () => new Animated.Value(0))).current;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
    const cycle = 1600;
    const loops = values.map((v, i) =>
      Animated.sequence([
        Animated.delay((i * cycle) / rings),
        Animated.loop(
          Animated.sequence([
            Animated.timing(v, { toValue: 1, duration: cycle, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
          ])
        ),
      ])
    );
    loops.forEach((l) => l.start());
    const stop = setTimeout(() => {
      loops.forEach((l) => l.stop());
      values.forEach((v) => v.setValue(0));
      setVisible(false);
    }, durationMs);
    return () => {
      clearTimeout(stop);
      loops.forEach((l) => l.stop());
    };
  }, [playKey]);

  if (!visible) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      {values.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 2,
            borderColor: color,
            backgroundColor: `${color}22`,
            opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.7, 0] }),
            transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, spread] }) }],
          }}
        />
      ))}
    </View>
  );
};

export default PulseRings;
