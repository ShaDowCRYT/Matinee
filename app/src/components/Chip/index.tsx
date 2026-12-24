import React from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import type { ChipProps } from "./types";

export function Chip({ kind, label, sublabel, selected = false, disabled = false, soldOut = false, onPress, accessibilityLabel }: ChipProps) {
  const { color } = useTheme();
  const blocked = disabled || soldOut;
  const bg = selected ? color.accentDefault : color.surfaceRaised;
  const borderColor = selected ? color.accentDefault : color.borderStrong;
  const primaryColor = selected ? "textOnAccent" : blocked ? "textSecondary" : "textPrimary";
  const secondaryColor = selected ? "textOnAccent" : "textSecondary";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled: blocked }}
      disabled={blocked}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.xs,
        borderRadius: tokens.radius.md,
        borderWidth: 1,
        borderColor: blocked ? color.borderSubtle : borderColor,
        backgroundColor: blocked ? color.surfaceRaised : pressed && !selected ? color.surface : bg,
        alignItems: "center",
        justifyContent: "center",
        opacity: 1,
      })}
    >
      <View style={{ alignItems: "center" }}>
        <Text variant={kind === "date" ? "callout" : "callout"} color={primaryColor as any} style={soldOut && kind === "time" ? { textDecorationLine: "line-through" } : undefined}>
          {label}
        </Text>
        {sublabel ? (
          <Text variant="caption" color={secondaryColor as any} style={{ marginTop: tokens.space.xxs }}>
            {soldOut ? "Sold out" : sublabel}
          </Text>
        ) : soldOut ? (
          <Text variant="caption" color="textSecondary" style={{ marginTop: tokens.space.xxs }}>Sold out</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export type { ChipProps } from "./types";
