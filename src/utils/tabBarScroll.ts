/**
 * Hide-on-scroll tab bar (like X / Threads / Instagram), on Information, Notifications and Chats only.
 * Scrolling down slides the floating tab bar away; scrolling up (or reaching the top) brings it back.
 * On Electricity and Security the bar never moves.
 *
 * Usage in a tab screen:  const onTabScroll = tabBarScrollFor("Messages");  (outside the component)
 *                         <FlatList onScroll={onTabScroll} scrollEventThrottle={16} … />
 */
import { Animated, Easing, NativeScrollEvent, NativeSyntheticEvent } from "react-native";

type HidingTab = "Information" | "Notifications" | "Messages";

/** 0 = fully shown, 1 = fully hidden */
export const tabBarHidden = new Animated.Value(0);

let hidden = false;
let activeTab = "Electricity";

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

export const showTabBar = () => animateTo(false);

/** The navigator calls this whenever a tab opens: every tab starts with the bar showing. */
export const onTabFocus = (name: string) => {
  activeTab = name;
  showTabBar();
};

export const tabBarScrollFor = (tab: HidingTab) => {
  let lastY = 0;
  return (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    // Ignore the bounce past either end, which looks like scrolling the other way
    const maxY = Math.max(0, contentSize.height - layoutMeasurement.height);
    const y = Math.min(maxY, Math.max(0, contentOffset.y));
    const dy = y - lastY;
    lastY = y;
    // A list can keep gliding after another tab is opened; it must not hide the bar there
    if (activeTab !== tab) return;
    if (y <= 30) animateTo(false); // near the top → always visible
    else if (dy > 6) animateTo(true); // scrolling down
    else if (dy < -6) animateTo(false); // scrolling up
  };
};
