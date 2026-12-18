/**
 * Hide-on-scroll tab bar (like X / Threads / Instagram).
 * Scrolling down slides the floating tab bar away; scrolling up (or reaching the top) brings it back.
 *
 * Usage in a tab screen's list:  <FlatList onScroll={tabBarOnScroll} scrollEventThrottle={16} … />
 */
import { Animated, Easing, NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** 0 = fully shown, 1 = fully hidden */
export const tabBarHidden = new Animated.Value(0);

let hidden = false;
let lastY = 0;

const animateTo = (hide: boolean) => {
  if (hidden === hide) return;
  hidden = hide;
  Animated.timing(tabBarHidden, {
    toValue: hide ? 1 : 0,
    duration: hide ? 220 : 180,
    easing: Easing.out(Easing.cubic),
    useNativeDriver: true,
  }).start();
};

export const showTabBar = () => {
  lastY = 0;
  animateTo(false);
};

export const tabBarOnScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
  const y = e.nativeEvent.contentOffset.y;
  const dy = y - lastY;
  if (y <= 30) animateTo(false); // near the top → always visible
  else if (dy > 6) animateTo(true); // scrolling down
  else if (dy < -6) animateTo(false); // scrolling up
  lastY = y;
};
