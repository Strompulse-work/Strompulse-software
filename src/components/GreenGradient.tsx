// src/components/GreenGradient.tsx — the StromPulse button fill: a gradient of two deep greens
// (first used on the Security tab's "Go" buttons). Every green button in the app uses it.
//
//   <GXStack borderRadius={20} height={50} …>…</GXStack>   — drop-in for a green <XStack>
//   <GYStack …>…</GYStack>                                   — drop-in for a green <YStack>
//   <GradientFill radius={14} />                             — put inside any box to fill it
import React from "react";
import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { XStack, YStack } from "tamagui";

export const DEEP_GREENS = ["#22CC8A", "#0B9F68"] as const;

/** Fills its parent with the green gradient, rounded to the given radius (no clipping needed, so shadows stay). */
export const GradientFill = ({ radius = 0 }: { radius?: number }) => (
  <LinearGradient
    colors={DEEP_GREENS as any}
    start={{ x: 0, y: 0 }}
    end={{ x: 1, y: 1 }}
    pointerEvents="none"
    style={[StyleSheet.absoluteFillObject, { borderRadius: radius }]}
  />
);

const radiusOf = (props: any) => (typeof props.borderRadius === "number" ? props.borderRadius : 0);

/** A green XStack button — same props as XStack; any backgroundColor is replaced by the gradient. */
export const GXStack = ({ children, backgroundColor, ...props }: any) => (
  <XStack {...props}>
    <GradientFill radius={radiusOf(props)} />
    {children}
  </XStack>
);

/** A green YStack button — same props as YStack; any backgroundColor is replaced by the gradient. */
export const GYStack = ({ children, backgroundColor, ...props }: any) => (
  <YStack {...props}>
    <GradientFill radius={radiusOf(props)} />
    {children}
  </YStack>
);
