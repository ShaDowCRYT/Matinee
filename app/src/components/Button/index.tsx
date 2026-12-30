import React, { useEffect, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, View, ViewStyle } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import { haptic } from "../../lib/haptics";
import type { ButtonProps } from "./types";

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "medium",
  loading = false,
  disabled = false,
  accessibilityLabel,
  style,
}: ButtonProps) {
  const { color } = useTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (mounted) setReduceMotion(v); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);
  const isDisabled = disabled || loading;
  const minHeight = size === "medium" ? 48 : 36;
  const paddingHorizontal = size === "medium" ? tokens.space.lg : tokens.space.md;

  const bg = variant === "primary" ? color.accentDefault : variant === "secondary" ? color.surfaceRaised : "transparent";
  const bgPressed = variant === "primary" ? color.accentPressed : variant === "secondary" ? color.surfaceRaised : "transparent";
  const textColor = variant === "primary" ? "textOnAccent" : variant === "secondary" ? "textPrimary" : "textAccent";
  const borderColor = variant === "secondary" ? color.borderStrong : "transparent";
  const borderWidth = variant === "secondary" ? 1.5 : 0;

  return (
    <Pressable
      onPress={() => {
        void haptic("light", reduceMotion);
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      hitSlop={size === "small" ? { top: 4, bottom: 4, left: 4, right: 4 } : undefined}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight,
          minWidth: 44,
          backgroundColor: isDisabled ? color.surfaceRaised : pressed ? bgPressed : bg,
          borderRadius: tokens.radius.md,
          borderWidth,
          borderColor: isDisabled ? color.borderSubtle : borderColor,
          paddingHorizontal,
          paddingVertical: tokens.space.xs,
          opacity: isDisabled ? 1 : 1,
        },
        style as ViewStyle,
      ]}
    >
      {loading ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.xs }}>
          <ActivityIndicator color={variant === "primary" ? color.textOnAccent : color.textPrimary} />
          <Text variant="callout" color={variant === "primary" ? "textOnAccent" : "textPrimary"}>
            {label}
          </Text>
        </View>
      ) : (
        <Text variant="callout" color={isDisabled ? "textSecondary" : textColor}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center" },
});

export type { ButtonProps } from "./types";
