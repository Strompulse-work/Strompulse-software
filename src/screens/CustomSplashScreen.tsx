import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated, Easing } from "react-native";
import Svg, { Path } from "react-native-svg";

// "Strompulse" rises in letter by letter, all in brand green, then a heartbeat-style pulse line draws in.
const WORD = "Strompulse";
// Same deep green as the S logo, for the name and the pulse line
const GREEN = "#1F4B29";

// Timeline (ms)
const NAME_START = 600;
const LETTER_STAGGER = 55;
const WAVE_START = 1650;
const WAVE_DURATION = 1000;

const WAVE_PATH = "M2 14 H38 L46 4 L54 24 L62 8 L68 14 H118";
const WAVE_LENGTH = 160; // ≥ path length, used for the draw-on dash trick

const AnimatedPath = Animated.createAnimatedComponent(Path);

const CustomSplashScreen = () => {
  // Logo
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  // Name: one value per letter (0 → hidden below, 1 → in place)
  const letters = useRef(WORD.split("").map(() => new Animated.Value(0))).current;
  // Pulse line
  const waveOpacity = useRef(new Animated.Value(0)).current;
  const waveDraw = useRef(new Animated.Value(0)).current; // SVG prop → JS driver

  useEffect(() => {
    const logoIn = Animated.parallel([
      Animated.timing(logoOpacity, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(logoScale, { toValue: 1, friction: 5, tension: 30, useNativeDriver: true }),
    ]);

    const nameIn = Animated.sequence([
      Animated.delay(NAME_START),
      Animated.stagger(
        LETTER_STAGGER,
        letters.map((v) =>
          Animated.timing(v, { toValue: 1, duration: 380, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true })
        )
      ),
    ]);

    const waveFade = Animated.sequence([
      Animated.delay(WAVE_START),
      Animated.timing(waveOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]);
    const waveDrawIn = Animated.sequence([
      Animated.delay(WAVE_START),
      Animated.timing(waveDraw, { toValue: 1, duration: WAVE_DURATION, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
    ]);

    const nativeAnims = Animated.parallel([logoIn, nameIn, waveFade]);
    nativeAnims.start();
    waveDrawIn.start();
    return () => {
      nativeAnims.stop();
      waveDrawIn.stop();
    };
  }, []);

  return (
    <View style={styles.container}>
      <Animated.Image
        source={require("../../assets/images/strompulselogo.png")}
        style={[styles.logo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
      />

      <View style={styles.nameRow} accessible accessibilityLabel="Strompulse">
        {WORD.split("").map((ch, i) => (
          <Animated.Text
            key={`${ch}-${i}`}
            style={[
              styles.letter,
              {
                opacity: letters[i],
                transform: [{ translateY: letters[i].interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
              },
            ]}
          >
            {ch}
          </Animated.Text>
        ))}
      </View>

      <Animated.View style={[styles.wave, { opacity: waveOpacity }]}>
        <Svg width={120} height={28} viewBox="0 0 120 28">
          <AnimatedPath
            d={WAVE_PATH}
            fill="none"
            stroke={GREEN}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={WAVE_LENGTH}
            strokeDashoffset={waveDraw.interpolate({ inputRange: [0, 1], outputRange: [WAVE_LENGTH, 0] })}
          />
        </Svg>
      </Animated.View>

      <View style={styles.madeIn}>
        <Text style={styles.madeInText}>Developed in Nigeria</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 120,
    height: 120,
    resizeMode: "contain",
  },
  nameRow: {
    flexDirection: "row",
    marginTop: 20,
  },
  letter: {
    fontFamily: "SoraTitle-Bold",
    fontSize: 27,
    color: GREEN,
    letterSpacing: 0.3,
  },
  wave: {
    marginTop: 10,
  },
  madeIn: {
    position: "absolute",
    bottom: 56,
    backgroundColor: "#E6F4EA",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 7,
  },
  madeInText: {
    fontFamily: "DMSans_600SemiBold",
    fontSize: 13,
    color: GREEN,
  },
});

export default CustomSplashScreen;
