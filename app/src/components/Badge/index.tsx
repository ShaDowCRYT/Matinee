import React from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import type { BadgeProps, BadgeType } from "./types";

export function Badge({ type, label, accessibilityLabel }: BadgeProps) {
  const { color } = useTheme();
  const tone = toneFor(type, color);
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={{ alignSelf: "flex-start", borderRadius: tokens.radius.xs, overflow: "hidden", paddingHorizontal: tokens.space.xs, paddingVertical: tokens.space.xxs }}
    >
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: tone, opacity: 0.16 }} />
      <Text variant="caption" style={{ color: tone }}>{label}</Text>
    </View>
  );
}

function toneFor(type: BadgeType, color: ReturnType<typeof useTheme>["color"]) {
  const map = {
    paid: color.statusSuccess,
    refunded: color.statusInfo,
    cancelled: color.statusError,
    soldOut: color.statusError,
    stale: color.textAccent,
    rating: color.textAccent,
  } as const;
  return map[type];
}

export type { BadgeProps, BadgeType } from "./types";


