// src/components/AnimatedIcons.tsx — icons that animate for the first few seconds after a tab opens.
//   <JourneyIcon />  a route that draws itself as an "S" (start dot → winding path → end pin)
//   <ToolsIcon />    four tiles that pop in one after another
//   <SpinningGear /> a settings gear that turns
// Change `playKey` (e.g. a counter bumped on tab focus) to play them again.
import React, { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { GearSix } from "phosphor-react-native";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Runs `make()` in a loop for durationMs, then settles at the end value
const usePlayFor = (value: Animated.Value, make: () => Animated.CompositeAnimation, durationMs: number, playKey: any, settle = 1) => {
  useEffect(() => {
    value.setValue(0);
    const loop = Animated.loop(make());
    loop.start();
    const t = setTimeout(() => {
      loop.stop();
      Animated.timing(value, { toValue: settle, duration: 250, useNativeDriver: false }).start();
    }, durationMs);
    return () => { clearTimeout(t); loop.stop(); };
  }, [playKey]);
};

// ---------- Share your journey: the route draws an S ----------
const S_PATH = "M27 7.5 C 17 5.5, 10.5 9.5, 12 15 C 13.5 20.5, 27 19.5, 28 25.5 C 29 31.5, 21 34, 12 32";
const S_LEN = 90;

export const JourneyIcon = ({ size = 34, color, playKey, durationMs = 5000 }: { size?: number; color: string; playKey?: any; durationMs?: number }) => {
  const draw = useRef(new Animated.Value(1)).current;
  usePlayFor(
    draw,
    () => Animated.sequence([
      Animated.timing(draw, { toValue: 0, duration: 0, useNativeDriver: false }),
      Animated.timing(draw, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
      Animated.delay(400),
    ]),
    durationMs,
    playKey
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {/* faint full route underneath */}
      <Path d={S_PATH} stroke={color} strokeOpacity={0.18} strokeWidth={3} fill="none" strokeLinecap="round" />
      <AnimatedPath
        d={S_PATH}
        stroke={color}
        strokeWidth={3}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={S_LEN}
        strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [S_LEN, 0] })}
      />
      <Circle cx={27} cy={7.5} r={3.6} fill={color} />
      <AnimatedCircle cx={12} cy={32} r={draw.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0, 0, 4.2] })} fill="none" stroke={color} strokeWidth={2.6} />
    </Svg>
  );
};

// ---------- Tools: four tiles pop in turn ----------
export const ToolsIcon = ({ size = 32, color, playKey, durationMs = 5000 }: { size?: number; color: string; playKey?: any; durationMs?: number }) => {
  const t = useRef(new Animated.Value(1)).current;
  usePlayFor(
    t,
    () => Animated.sequence([
      Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: false }),
      Animated.timing(t, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: false }),
      Animated.delay(250),
    ]),
    durationMs,
    playKey
  );
  const tile = Math.round(size * 0.4);
  const gap = size - tile * 2;
  const scaleFor = (i: number) =>
    t.interpolate({
      inputRange: [0, i * 0.2, i * 0.2 + 0.12, i * 0.2 + 0.24, 1],
      outputRange: [1, 1, 0.55, 1, 1],
      extrapolate: "clamp",
    });
  return (
    <View style={{ width: size, height: size, flexDirection: "row", flexWrap: "wrap", gap }}>
      {[0, 1, 3, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: tile, height: tile, borderRadius: tile * 0.28,
            backgroundColor: i === 0 || i === 2 ? color : "transparent",
            borderWidth: 2.4, borderColor: color, opacity: i === 0 || i === 2 ? 0.9 : 1,
            transform: [{ scale: scaleFor(i) }],
          }}
        />
      ))}
    </View>
  );
};

// ---------- Security settings: the gear turns ----------
export const SpinningGear = ({ size = 24, color, playKey, durationMs = 5000 }: { size?: number; color: string; playKey?: any; durationMs?: number }) => {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    spin.setValue(0);
    const anim = Animated.timing(spin, { toValue: durationMs / 2500, duration: durationMs, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [playKey]);
  return (
    <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
      <GearSix size={size} color={color} weight="duotone" />
    </Animated.View>
  );
};
