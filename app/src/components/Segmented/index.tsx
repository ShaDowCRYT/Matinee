import React from "react";
import { Pressable, View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Text } from "../Text";
import type { SegmentedProps } from "./types";

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedProps<T>) {
  const { color } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: "row",
        backgroundColor: color.surface,
        borderRadius: tokens.radius.full,
        padding: tokens.space.xxs,
        gap: tokens.space.xxs,
      }}
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.key)}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: tokens.radius.full,
              backgroundColor: active ? color.surfaceRaised : "transparent",
            }}
          >
            <Text variant="callout" color={active ? "textPrimary" : "textSecondary"}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export type { SegmentedOption, SegmentedProps } from "./types";
