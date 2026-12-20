// src/screens/CustomSplashScreen.tsx — the opening screen: the real logo in its own green, on white.
// The logo's two halves slide together, the pulse arrow draws through it and the name rises in. Once the app
// is ready (`leaving`), the white lifts away like a wave and shows the app underneath.
import React, { useEffect, useState } from "react";
import { Animated, Easing, StatusBar, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import LogoMark, { LOGO_DRAW_MS } from "../components/brand/LogoMark";

const WORD = "Strompulse";
// The logo's own deep green, also used for the name
const GREEN = "#1F4B29";
const LOGO_START = 150;
const NAME_START = LOGO_START + 950;

/** From opening until the logo and name have settled (ms) */
export const SPLASH_MS = LOGO_START + LOGO_DRAW_MS + 1000;

// Green waves trail behind the white one
const TRAIL = ["#B8F7DF", "#4FDCA6", "#14B87C", "#0F8C5E"];
const EDGE = 120;

const Curtain = ({ color, height, style, flip, children }: { color: string; height: number; style: any; flip?: boolean; children?: React.ReactNode }) => (
  <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0, height: height + EDGE }, style]}>
    <View style={{ height: height + 1, backgroundColor: color }} />
    <View style={{ height: EDGE, marginTop: -1, transform: [{ scaleX: flip ? -1 : 1 }] }}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Path d="M0 0H100V30C86 4 70 10 54 44C38 80 18 104 0 84Z" fill={color} />
      </Svg>
    </View>
    {children}
  </Animated.View>
);

const CustomSplashScreen = ({ leaving = false, onGone }: { leaving?: boolean; onGone?: () => void }) => {
  const { height } = useWindowDimensions();
  const [letters] = useState(() => WORD.split("").map(() => new Animated.Value(0)));
  const [breathe] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const name = Animated.stagger(50, letters.map((v) =>
      Animated.timing(v, { toValue: 1, delay: NAME_START, duration: 380, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true })));
    name.start();
    // A slow breath while the app finishes loading on a poor network
    const idle = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const t = setTimeout(() => idle.start(), SPLASH_MS + 300);
    return () => { name.stop(); idle.stop(); clearTimeout(t); };
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const run = Animated.timing(lift, { toValue: 1, duration: 1150, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) onGone?.(); });
    return () => run.stop();
  }, [leaving]);

  const up = (start: number, end: number) => ({
    transform: [{ translateY: lift.interpolate({ inputRange: [start, end], outputRange: [0, -(height + EDGE + 10)], extrapolate: "clamp" }) }],
  });

  return (
    // While it lifts, touches go through to the app
    <View style={StyleSheet.absoluteFill} pointerEvents={leaving ? "none" : "auto"}>
      <StatusBar barStyle={leaving ? "light-content" : "dark-content"} />
      {TRAIL.map((color, i) => <Curtain key={color} color={color} height={height} flip={i % 2 === 1} style={up(0.28 - i * 0.07, 1 - i * 0.06)} />)}
      <Curtain color="#FFFFFF" height={height} style={up(0, 0.76)}>
        <View style={[styles.center, { height }]}>
          <Animated.View style={{ transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }}>
            <LogoMark height={88} color={GREEN} animate delay={LOGO_START} />
          </Animated.View>
          <View style={styles.nameRow} accessible accessibilityLabel="Strompulse">
            {WORD.split("").map((ch, i) => (
              <Animated.Text key={`${ch}-${i}`} style={[styles.letter, {
                opacity: letters[i],
                transform: [{ translateY: letters[i].interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
              }]}>{ch}</Animated.Text>
            ))}
          </View>
          <View style={styles.madeIn}><Text style={styles.madeInText}>Developed in Nigeria</Text></View>
        </View>
      </Curtain>
    </View>
  );
};

const styles = StyleSheet.create({
  center: { position: "absolute", left: 0, right: 0, top: 0, justifyContent: "center", alignItems: "center" },
  nameRow: { flexDirection: "row", marginTop: 22 },
  letter: { fontFamily: "SoraTitle-Bold", fontSize: 27, color: GREEN, letterSpacing: 0.3 },
  madeIn: { position: "absolute", bottom: 56, backgroundColor: "#E6F4EA", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 7 },
  madeInText: { fontFamily: "DMSans_600SemiBold", fontSize: 13, color: GREEN },
});

export default CustomSplashScreen;
