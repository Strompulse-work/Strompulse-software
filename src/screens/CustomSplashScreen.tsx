import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated, Easing } from "react-native";
import Svg, { Path } from "react-native-svg";

// "Welcome to" fades up word by word, then "Strompulse" rises in letter by letter
// ("Strom" dark, "pulse" brand green), then a heartbeat-style pulse line draws in.
const WELCOME_WORDS = ["Welcome", "to"];
const WORD = "Strompulse";
const GREEN_FROM = 5; // index where "pulse" starts
const GREEN = "#00A878";

// Timeline (ms)
const WELCOME_START = 450;
const WELCOME_STAGGER = 180;
const NAME_START = 1050;
const LETTER_STAGGER = 55;
const WAVE_START = 2100;
const WAVE_DURATION = 1000;

const WAVE_PATH = "M2 14 H38 L46 4 L54 24 L62 8 L68 14 H118";
const WAVE_LENGTH = 160; // ≥ path length, used for the draw-on dash trick

const AnimatedPath = Animated.createAnimatedComponent(Path);

const CustomSplashScreen = () => {
  // Logo
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  // "Welcome to": one value per word
  const words = useRef(WELCOME_WORDS.map(() => new Animated.Value(0))).current;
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

    const welcomeIn = Animated.sequence([
      Animated.delay(WELCOME_START),
      Animated.stagger(
        WELCOME_STAGGER,
        words.map((v) => Animated.timing(v, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }))
      ),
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

    const nativeAnims = Animated.parallel([logoIn, welcomeIn, nameIn, waveFade]);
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

      <View style={styles.welcomeRow} accessible accessibilityLabel="Welcome to Strompulse">
        {WELCOME_WORDS.map((w, i) => (
          <Animated.Text
            key={w}
            style={[
              styles.welcome,
              {
                opacity: words[i],
                transform: [{ translateY: words[i].interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
              },
            ]}
          >
            {w}
          </Animated.Text>
        ))}
      </View>

      <View style={styles.nameRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WORD.split("").map((ch, i) => (
          <Animated.Text
            key={`${ch}-${i}`}
            style={[
              styles.letter,
              i >= GREEN_FROM && styles.letterGreen,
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
  welcomeRow: {
    flexDirection: "row",
    marginTop: 20,
  },
  welcome: {
    fontFamily: "Chirp-Medium",
    fontSize: 16,
    color: "#64748B",
    letterSpacing: 1.5,
    marginHorizontal: 3,
  },
  nameRow: {
    flexDirection: "row",
    marginTop: 2,
  },
  letter: {
    fontFamily: "SoraTitle-Bold",
    fontSize: 30,
    color: "#0F172A",
    letterSpacing: 0.3,
  },
  letterGreen: {
    color: GREEN,
  },
  wave: {
    marginTop: 10,
  },
});

export default CustomSplashScreen;
