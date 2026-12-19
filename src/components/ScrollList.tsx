// src/components/ScrollList.tsx — lists whose scroll bar is always visible while there is more to see.
// iPhone fades its own scroll bar out as soon as scrolling stops, so there we draw one that stays.
// Android can keep its own bar on screen (persistentScrollbar).
//
// Use exactly like ScrollView / FlatList / SectionList. `scrollIndicatorInsets` moves the bar's ends.
import React, { useRef, useState } from "react";
import {
  Animated, FlatList, LayoutChangeEvent, LayoutRectangle, NativeScrollEvent, NativeSyntheticEvent,
  Platform, ScrollView, SectionList,
} from "react-native";
import { useFresh } from "../theme/fresh";

const WIDTH = 4;
const MIN_LENGTH = 36;

const withScrollBar = (List: any) => {
  const Persistent = (props: any) => <List {...props} showsVerticalScrollIndicator persistentScrollbar />;

  const Drawn = ({ onLayout, onContentSizeChange, onScroll, ...props }: any) => {
    const colors = useFresh();
    const [box, setBox] = useState<LayoutRectangle | null>(null);
    const [contentH, setContentH] = useState(0);
    const [y] = useState(() => new Animated.Value(0));
    const lastOffset = useRef(0);

    const top = props.scrollIndicatorInsets?.top ?? 6;
    const bottom = props.scrollIndicatorInsets?.bottom ?? 6;
    const track = box ? box.height - top - bottom : 0;
    const visible = !!box && track > MIN_LENGTH && contentH > box.height + 4;
    const length = visible ? Math.max(MIN_LENGTH, (box!.height / contentH) * track) : 0;

    const place = (offset: number, boxH: number, fullH: number) => {
      lastOffset.current = offset;
      const room = boxH - top - bottom;
      const len = Math.max(MIN_LENGTH, (boxH / Math.max(fullH, 1)) * room);
      const progress = Math.min(1, Math.max(0, offset / Math.max(fullH - boxH, 1)));
      y.setValue(progress * Math.max(0, room - len));
    };

    return (
      <>
        <List
          scrollEventThrottle={16}
          {...props}
          showsVerticalScrollIndicator={false}
          onLayout={(e: LayoutChangeEvent) => {
            const l = e.nativeEvent.layout;
            setBox(l);
            place(lastOffset.current, l.height, contentH);
            onLayout?.(e);
          }}
          onContentSizeChange={(w: number, h: number) => {
            setContentH(h);
            if (box) place(lastOffset.current, box.height, h);
            onContentSizeChange?.(w, h);
          }}
          onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            place(contentOffset.y, layoutMeasurement.height, contentSize.height);
            onScroll?.(e);
          }}
        />
        {visible && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute", top: box!.y + top, left: box!.x + box!.width - WIDTH - 3,
              width: WIDTH, height: length, borderRadius: WIDTH / 2, backgroundColor: colors.sub, opacity: 0.6,
              transform: [{ translateY: y }],
            }}
          />
        )}
      </>
    );
  };

  return Platform.OS === "ios" ? Drawn : Persistent;
};

export const ScrollBox = withScrollBar(ScrollView) as unknown as typeof ScrollView;
export const ScrollFlatList = withScrollBar(FlatList) as unknown as typeof FlatList;
export const ScrollSectionList = withScrollBar(SectionList) as unknown as typeof SectionList;
