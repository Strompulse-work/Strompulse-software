// src/components/Skeleton.tsx — grey placeholder shapes shown while a page loads (instead of a spinner).
//   <Sk w={120} h={14} />        one shape
//   <SkeletonFeed />             posts        <SkeletonList />    rows with a round picture
//   <SkeletonDetail />           one post     <SkeletonProfile /> a person's page
//   <SkeletonCards />            big cards    <SkeletonChat />    message bubbles
//   <SkeletonHome />             the Electricity tab
//   <SkeletonSafety />           the Security tab
import React, { createContext, useContext, useEffect, useRef } from "react";
import { Animated, Easing, StyleProp, View, ViewStyle } from "react-native";
import { useTheme } from "../theme/ThemeContext";

const Fade = createContext<Animated.Value | null>(null);

/** One soft fade shared by every shape inside it. Read as "Loading" by screen readers. */
export const SkeletonGroup = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.45, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Fade.Provider value={v}>
      <View style={style} accessible accessibilityLabel="Loading" accessibilityRole="progressbar">{children}</View>
    </Fade.Provider>
  );
};

type SkProps = { w?: number | `${number}%`; h?: number; r?: number; style?: any };

export const Sk = ({ w = "100%", h = 12, r, style }: SkProps) => {
  const { isDarkMode } = useTheme();
  const opacity = useContext(Fade) ?? 1;
  return <Animated.View style={[{ width: w, height: h, borderRadius: r ?? Math.min(h / 2, 8), backgroundColor: isDarkMode ? "#29312D" : "#E3E8E5", opacity }, style]} />;
};

const useCard = () => {
  const { isDarkMode } = useTheme();
  return { backgroundColor: isDarkMode ? "#171C19" : "#FFFFFF", borderColor: isDarkMode ? "#252C28" : "#EEF1EF" };
};

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

const PostShape = ({ image }: { image?: boolean }) => {
  const card = useCard();
  return (
    <View style={{ ...card, borderBottomWidth: 1, padding: 16, flexDirection: "row", gap: 12 }}>
      <Sk w={42} h={42} r={21} />
      <View style={{ flex: 1, gap: 9 }}>
        <View style={{ flexDirection: "row", gap: 8 }}><Sk w="42%" h={13} /><Sk w="18%" h={13} /></View>
        <Sk w="96%" /><Sk w="82%" />
        {image && <Sk h={150} r={16} style={{ marginTop: 4 }} />}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6, paddingRight: 20 }}>
          {times(4).map((i) => <Sk key={i} w={34} h={12} />)}
        </View>
      </View>
    </View>
  );
};

export const SkeletonFeed = ({ count = 5 }: { count?: number }) => (
  <SkeletonGroup>{times(count).map((i) => <PostShape key={i} image={i % 3 === 1} />)}</SkeletonGroup>
);

export const SkeletonList = ({ count = 8, padding = 18, avatar = 46 }: { count?: number; padding?: number; avatar?: number }) => (
  <SkeletonGroup style={{ paddingHorizontal: padding, paddingTop: 6 }}>
    {times(count).map((i) => (
      <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
        <Sk w={avatar} h={avatar} r={avatar / 2} />
        <View style={{ flex: 1, gap: 8 }}><Sk w={i % 2 ? "46%" : "58%"} h={13} /><Sk w={i % 2 ? "78%" : "66%"} h={11} /></View>
        <Sk w={30} h={10} />
      </View>
    ))}
  </SkeletonGroup>
);

export const SkeletonCards = ({ count = 4, height = 92, padding = 0 }: { count?: number; height?: number; padding?: number }) => {
  const card = useCard();
  return (
    <SkeletonGroup style={{ paddingHorizontal: padding, gap: 12 }}>
      {times(count).map((i) => (
        <View key={i} style={{ ...card, borderWidth: 1, borderRadius: 24, minHeight: height, padding: 16, flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Sk w={46} h={46} r={23} />
          <View style={{ flex: 1, gap: 9 }}><Sk w="54%" h={14} /><Sk w="90%" /><Sk w="70%" /></View>
        </View>
      ))}
    </SkeletonGroup>
  );
};

export const SkeletonDetail = ({ comments = 4 }: { comments?: number }) => (
  <SkeletonGroup>
    <PostShape image />
    <View style={{ padding: 16, gap: 18 }}>
      {times(comments).map((i) => (
        <View key={i} style={{ flexDirection: "row", gap: 10 }}>
          <Sk w={34} h={34} r={17} />
          <View style={{ flex: 1, gap: 8 }}><Sk w="34%" h={12} /><Sk w={i % 2 ? "72%" : "88%"} h={11} /></View>
        </View>
      ))}
    </View>
  </SkeletonGroup>
);

export const SkeletonArticle = () => (
  <SkeletonGroup style={{ padding: 18, gap: 12 }}>
    <Sk w={110} h={22} r={11} />
    <Sk w="96%" h={22} /><Sk w="70%" h={22} />
    <Sk h={200} r={22} style={{ marginVertical: 8 }} />
    {times(7).map((i) => <Sk key={i} w={i === 6 ? "52%" : i % 2 ? "94%" : "100%"} />)}
  </SkeletonGroup>
);

export const SkeletonProfile = () => (
  <View>
    <SkeletonGroup style={{ alignItems: "center", paddingTop: 24, paddingBottom: 20, gap: 12 }}>
      <Sk w={88} h={88} r={44} />
      <Sk w={150} h={18} /><Sk w={110} h={12} />
      <View style={{ flexDirection: "row", gap: 30, marginTop: 8 }}>{times(4).map((i) => <View key={i} style={{ alignItems: "center", gap: 7 }}><Sk w={34} h={18} /><Sk w={50} h={10} /></View>)}</View>
    </SkeletonGroup>
    <SkeletonFeed count={3} />
  </View>
);

export const SkeletonChat = () => (
  <SkeletonGroup style={{ flex: 1, justifyContent: "flex-end", padding: 16, gap: 12 }}>
    {[["58%", 0], ["72%", 1], ["40%", 1], ["66%", 0], ["48%", 0], ["60%", 1]].map(([w, mine], i) => (
      <Sk key={i} w={w as any} h={i % 2 ? 54 : 40} r={18} style={{ alignSelf: mine ? "flex-end" : "flex-start" }} />
    ))}
  </SkeletonGroup>
);

export const SkeletonHome = () => (
  <SkeletonGroup style={{ flex: 1, paddingHorizontal: 18, paddingTop: 20, gap: 14 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Sk w={38} h={38} r={12} /><Sk w={130} h={20} /><Sk w={38} h={38} r={19} /></View>
    <Sk h={52} r={18} style={{ marginTop: 6 }} />
    <Sk h={46} r={23} />
    <Sk w={170} h={17} />
    <Sk h={128} r={26} />
    <Sk w={190} h={17} />
    <Sk h={48} r={22} />
    <Sk h={230} r={26} />
  </SkeletonGroup>
);

export const SkeletonSafety = () => (
  <SkeletonGroup style={{ flex: 1, paddingHorizontal: 18, paddingTop: 20, gap: 16 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Sk w={38} h={38} r={12} /><Sk w={130} h={20} /><Sk w={38} h={38} r={19} /></View>
    <Sk w={180} h={13} />
    <Sk h={68} r={22} />
    <View style={{ flexDirection: "row", justifyContent: "space-around", alignItems: "center" }}><Sk w={72} h={72} r={36} /><Sk w={104} h={104} r={52} /><Sk w={72} h={72} r={36} /></View>
    <Sk h={290} r={26} style={{ marginTop: 20 }} />
  </SkeletonGroup>
);
