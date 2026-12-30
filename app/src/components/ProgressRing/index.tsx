import React from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useTheme } from "../../theme/useTheme";
import { Text } from "../Text";
import type { ProgressRingProps } from "./types";

export function ProgressRing({ size = 48, strokeWidth = 4, progress, accessibilityLabel, showValue = true }: ProgressRingProps) {
  const { color } = useTheme();
  const clamped = Math.max(0, Math.min(1, progress));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped);
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel} accessibilityValue={{ now: Math.round(clamped * 100), min: 0, max: 100 }} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.surfaceRaised} strokeWidth={strokeWidth} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.accentDefault} strokeWidth={strokeWidth} fill="none" strokeDasharray={`${c} ${c}`} strokeDashoffset={offset} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      {showValue ? (
        <View style={{ position: "absolute" }}>
          <Text variant="caption" color="textSecondary">{Math.round(clamped * 100)}</Text>
        </View>
      ) : null}
    </View>
  );
}

export type { ProgressRingProps } from "./types";
