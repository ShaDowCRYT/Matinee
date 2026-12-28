import React from "react";
import { StyleSheet, View } from "react-native";

import { Icon } from "../Icon";
import { Text } from "../Text";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { formatRemaining } from "../../lib/serverClock";

export type HoldTimerProps = {
  remainingMs: number;
  accessibilityLabel?: string;
};

const WARNING_MS = 2 * 60 * 1000;

export function HoldTimer({ remainingMs, accessibilityLabel }: HoldTimerProps) {
  const { color } = useTheme();
  const urgent = remainingMs > 0 && remainingMs < WARNING_MS;
  const textColor = urgent ? color.statusError : color.textAccent;
  const label = formatRemaining(remainingMs);

  return (
    <View
      style={styles.row}
      accessibilityRole="timer"
      accessibilityLabel={accessibilityLabel ?? `Seats held for ${label}`}
    >
      <Icon name="clock" size="sm" color={urgent ? "statusError" : "textAccent"} />
      <Text variant="callout" style={{ color: textColor }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.xxs,
    minHeight: 44,
  },
});

export type { HoldTimerProps as HoldTimerPropsType } from "./types";
