// src/components/brand/LogoMark.tsx — the Strompulse logo, drawn so it can move:
// the two halves of the S slide in from opposite corners and join, then the pulse arrow draws through them.
import React, { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LOGO_BOTTOM, LOGO_BOX, LOGO_PULSE, LOGO_TOP } from "./logoPaths";

const VIEW = `${LOGO_BOX.x} ${LOGO_BOX.y} ${LOGO_BOX.w} ${LOGO_BOX.h}`;

/** How long the logo takes to finish drawing (ms), without `delay` */
export const LOGO_DRAW_MS = 1450;

const LogoMark = ({ height = 110, color = "#FFFFFF", pulseColor = color, animate = false, delay = 0 }: {
  height?: number; color?: string; pulseColor?: string; animate?: boolean; delay?: number;
}) => {
  const width = (height * LOGO_BOX.w) / LOGO_BOX.h;
  const [join] = useState(() => new Animated.Value(animate ? 0 : 1));
  const [draw] = useState(() => new Animated.Value(animate ? 0 : 1));
  const [beat] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!animate) return;
    const run = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(join, { toValue: 1, duration: 620, easing: Easing.out(Easing.back(1.15)), useNativeDriver: true }),
      Animated.timing(draw, { toValue: 1, duration: 560, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      // One heartbeat as the arrow lands
      Animated.timing(beat, { toValue: 1, duration: 270, easing: Easing.linear, useNativeDriver: true }),
    ]);
    run.start();
    return () => run.stop();
  }, []);

  const half = (dx: number, dy: number) => ({
    opacity: join.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateX: join.interpolate({ inputRange: [0, 1], outputRange: [dx * width, 0] }) },
      { translateY: join.interpolate({ inputRange: [0, 1], outputRange: [dy * height, 0] }) },
    ],
  });
  const shape = (d: string, fill: string) => (
    <Svg width={width} height={height} viewBox={VIEW}><Path d={d} fill={fill} fillRule="evenodd" /></Svg>
  );

  return (
    <Animated.View
      accessible accessibilityRole="image" accessibilityLabel="Strompulse logo"
      style={{ width, height, transform: [{ scale: beat.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.08, 1] }) }] }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, half(0.55, -0.4)]}>{shape(LOGO_TOP, color)}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, half(-0.55, 0.4)]}>{shape(LOGO_BOTTOM, color)}</Animated.View>
      {/* A window slides open from the left while the arrow inside it stays still, so it looks drawn */}
      <Animated.View style={[StyleSheet.absoluteFill, { overflow: "hidden", transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }], opacity: draw.interpolate({ inputRange: [0, 0.02, 1], outputRange: [0, 1, 1] }) }]}>
        <Animated.View style={{ transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] }}>
          {shape(LOGO_PULSE, pulseColor)}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
};

export default LogoMark;
