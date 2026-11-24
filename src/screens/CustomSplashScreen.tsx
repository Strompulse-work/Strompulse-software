import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated, Easing } from "react-native";

// "Strom" in dark, "pulse" in brand green — each letter rises in one after another
const WORD = "Strompulse";
const GREEN_FROM = 5; // index where "pulse" starts
const LETTER_STAGGER_MS = 55;

const CustomSplashScreen = () => {
  // Logo
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  // Name: one animated value per letter (0 → hidden below, 1 → in place)
  const letters = useRef(WORD.split("").map(() => new Animated.Value(0))).current;
  // Green pulse line under the name
  const lineScale = useRef(new Animated.Value(0)).current;
  const lineOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const logoIn = Animated.parallel([
      Animated.timing(logoOpacity, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(logoScale, { toValue: 1, friction: 5, tension: 30, useNativeDriver: true }),
    ]);

    const nameIn = Animated.stagger(
      LETTER_STAGGER_MS,
      letters.map((v) =>
        Animated.timing(v, { toValue: 1, duration: 380, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true })
      )
    );

    const lineIn = Animated.parallel([
      Animated.timing(lineOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.timing(lineScale, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);

    // Logo first, name starts while the logo settles, then the line sweeps in
    const anim = Animated.sequence([
      Animated.parallel([logoIn, Animated.sequence([Animated.delay(350), nameIn])]),
      lineIn,
    ]);
    anim.start();
    return () => anim.stop();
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

      <Animated.View style={[styles.line, { opacity: lineOpacity, transform: [{ scaleX: lineScale }] }]} />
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
    marginTop: 18,
  },
  letter: {
    fontFamily: "SoraTitle-Bold",
    fontSize: 30,
    color: "#0F172A",
    letterSpacing: 0.3,
  },
  letterGreen: {
    color: "#00C48A",
  },
  line: {
    marginTop: 10,
    width: 56,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#00C48A",
  },
});

export default CustomSplashScreen;