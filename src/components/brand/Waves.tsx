// src/components/brand/Waves.tsx — the flowing green waves behind the opening, welcome, login and sign-up screens.
// Each wave is drawn once and then only moved, so it stays smooth on slower phones.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, LayoutChangeEvent, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

export const W = { deep: "#0B3D2A", mint: "#7CF0C4" };

/** Where each screen's waves rest. Moving from one to another is what makes the screens flow together. */
export type WavePose = "welcome" | "login" | "signup" | "step";

// Back to front. x and y are shares of the header's width and height.
const COLORS = ["#4FDCA6", "#14B87C", "#0F8C5E", "#0B6446"];
type Spot = { x: number; y: number; turn: number };
const POSES: Record<WavePose, Spot[]> = {
  welcome: [{ x: -0.1, y: -0.5, turn: 7 }, { x: -0.3, y: -0.58, turn: 3 }, { x: -0.05, y: -0.7, turn: -2 }, { x: -0.35, y: -0.82, turn: -4 }],
  login: [{ x: -0.3, y: -0.62, turn: 4 }, { x: -0.1, y: -0.7, turn: 1 }, { x: -0.4, y: -0.82, turn: -3 }, { x: -0.15, y: -0.93, turn: -5 }],
  signup: [{ x: -0.02, y: -0.5, turn: 15 }, { x: -0.12, y: -0.62, turn: 12 }, { x: 0.0, y: -0.76, turn: 9 }, { x: -0.1, y: -0.92, turn: 6 }],
  step: [{ x: -0.36, y: -0.6, turn: 11 }, { x: -0.2, y: -0.7, turn: 8 }, { x: -0.4, y: -0.82, turn: 5 }, { x: -0.25, y: -0.96, turn: 2 }],
};

// A block filled down to a wavy lower edge, in a 100 × 100 box
const FILL = "M0 0H100V78C88 92 76 96 62 86C46 74 36 70 24 80C14 88 6 90 0 84Z";
let last: WavePose | null = null; // where the waves rested on the previous screen

export const Waves = ({ pose }: { pose: WavePose }) => {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [leg, setLeg] = useState<{ from: WavePose | null; to: WavePose }>(() => ({ from: last, to: pose }));
  const move = useRef(new Animated.Value(last === pose ? 1 : 0)).current;

  // Same screen, next step: carry on from where the waves are
  useEffect(() => {
    if (pose !== leg.to) { move.setValue(0); setLeg({ from: leg.to, to: pose }); }
  }, [pose]);

  const ready = !!box;
  useEffect(() => {
    if (!ready) return;
    last = leg.to;
    const run = Animated.timing(move, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [leg, ready]);

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: W.deep }]}
      onLayout={(e: LayoutChangeEvent) => { const { width, height } = e.nativeEvent.layout; setBox({ w: width, h: height }); }}
    >
      {!!box && COLORS.map((color, i) => {
        const b = POSES[leg.to][i];
        const a = leg.from ? POSES[leg.from][i] : { x: b.x, y: -1.6, turn: 0 };
        // On the way the waves swell down over the header, the lighter ones furthest
        const swell = (leg.from ? 0.5 : 0.25) - i * 0.06;
        const mid = 0.42 + i * 0.04;
        const through = (p: number, q: number, extra: number) => move.interpolate({ inputRange: [0, mid, 1], outputRange: [p, (p + q) / 2 + extra, q] });
        return (
          <Animated.View key={color} style={{
            position: "absolute", left: 0, top: 0, width: box.w * 1.7, height: box.h * 1.15,
            transform: [
              { translateX: through(a.x * box.w, b.x * box.w, -0.12 * box.w) },
              { translateY: through(a.y * box.h, b.y * box.h, swell * box.h) },
              { rotate: move.interpolate({ inputRange: [0, 1], outputRange: [`${a.turn}deg`, `${b.turn}deg`] }) },
            ],
          }}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><Path d={FILL} fill={color} /></Svg>
          </Animated.View>
        );
      })}
    </View>
  );
};

/** The white page's wavy top edge; sits along the bottom of the green header */
export const WaveEdge = ({ color = "#FFFFFF", height = 34, flip }: { color?: string; height?: number; flip?: boolean }) => (
  <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: -1, height, transform: [{ scaleX: flip ? -1 : 1 }] }}>
    <Svg width="100%" height="100%" viewBox="0 0 100 34" preserveAspectRatio="none">
      <Path d="M0 22C14 34 30 32 48 20C66 8 84 0 100 6V34H0Z" fill={color} />
    </Svg>
  </View>
);

/** Content that floats into place, one piece after another (`order` 0, 1, 2…) */
export const Rise = ({ order = 0, delay = 120, from = 26, sideways, style, children }: {
  order?: number; delay?: number; from?: number; sideways?: boolean; style?: any; children: React.ReactNode;
}) => {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.timing(v, { toValue: 1, delay: delay + order * 60, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, []);
  const shift = v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });
  return <Animated.View style={[{ opacity: v, transform: [sideways ? { translateX: shift } : { translateY: shift }] }, style]}>{children}</Animated.View>;
};
