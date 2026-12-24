import React, { useEffect } from "react";
import { AccessibilityInfo, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import type { SkeletonProps } from "./types";

export function Skeleton({ shape = "block", width = "100%", height, radius }: SkeletonProps) {
  const { color } = useTheme();
  const [reduceMotion, setReduceMotion] = React.useState(false);
  const progress = useSharedValue(0);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (mounted) setReduceMotion(v); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if (reduceMotion) { progress.value = 0; return; }
    progress.value = withRepeat(withTiming(1, { duration: 1200 }), -1, false);
  }, [progress, reduceMotion]);

  const dims = shapeDims(shape, width, height, radius);
  const shimmer = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.value - 0.5) * (typeof dims.width === "number" ? dims.width : 200) }] }));

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: dims.width, height: dims.height, borderRadius: dims.radius, backgroundColor: color.surfaceRaised, overflow: "hidden" }}>
      {!reduceMotion ? (
        <Animated.View style={[{ position: "absolute", top: 0, bottom: 0, width: 120 }, shimmer]}>
          <LinearGradient colors={["transparent", color.borderSubtle, "transparent"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function shapeDims(shape: SkeletonProps["shape"], width: SkeletonProps["width"], height?: number, radius?: number) {
  if (shape === "line") return { width: width ?? "100%", height: height ?? tokens.space.md, radius: radius ?? tokens.radius.xs };
  if (shape === "poster") return { width: width ?? 140, height: height ?? 210, radius: radius ?? tokens.radius.md };
  if (shape === "movieCard") return { width: width ?? 140, height: height ?? 260, radius: radius ?? tokens.radius.md };
  return { width: width ?? "100%", height: height ?? 120, radius: radius ?? tokens.radius.md };
}

export type { SkeletonProps } from "./types";
