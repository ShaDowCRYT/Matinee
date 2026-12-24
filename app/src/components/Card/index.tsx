import React from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Icon } from "../Icon";
import type { CardProps } from "./types";

export function Card({ children, variant = "plain", onPress, accessibilityLabel, style }: CardProps) {
  const { color } = useTheme();
  const base = {
    backgroundColor: color.surface,
    borderColor: color.borderSubtle,
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
    padding: tokens.space.md,
  } as const;

  if (variant === "tappable") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        hitSlop={8}
        style={({ pressed }) => [
          base,
          { backgroundColor: pressed ? color.surfaceRaised : color.surface, minHeight: 44 },
          style,
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }}>{children}</View>
          <Icon name="chevron-right" color="textSecondary" />
        </View>
      </Pressable>
    );
  }

  return <View style={[base, style]}>{children}</View>;
}

export type { CardProps } from "./types";
