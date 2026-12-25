import React from "react";
import { View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Icon } from "../Icon";
import { Text } from "../Text";
import type { FormAlertProps } from "./types";

export function FormAlert({ tone, message }: FormAlertProps) {
  const { color } = useTheme();
  const tint = tone === "error" ? color.statusError : color.statusInfo;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={message}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: tokens.space.xs,
        paddingVertical: tokens.space.sm,
        paddingHorizontal: tokens.space.md,
        borderRadius: tokens.radius.md,
        borderWidth: 1,
        borderColor: tint,
        backgroundColor: `${tint}24`,
      }}
    >
      <Icon name={tone === "error" ? "alert" : "info"} size="md" color={tone === "error" ? "statusError" : "statusInfo"} accessibilityLabel={tone === "error" ? "Error" : "Notice"} />
      <Text variant="callout" color={tone === "error" ? "statusError" : "statusInfo"} style={{ flex: 1 }}>
        {message}
      </Text>
    </View>
  );
}

export type { FormAlertProps, FormAlertTone } from "./types";
