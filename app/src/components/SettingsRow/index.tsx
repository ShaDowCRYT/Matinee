import React from "react";
import { Pressable, View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Icon } from "../Icon";
import { Text } from "../Text";
import type { SettingsRowProps } from "./types";

export function SettingsRow({
  icon,
  label,
  value,
  onPress,
  destructive = false,
  showDivider = false,
  disabled = false,
  accessibilityLabel,
}: SettingsRowProps) {
  const { color } = useTheme();
  const contentColor = destructive ? "statusError" : "textPrimary";
  return (
    <View
      style={{
        borderBottomWidth: showDivider ? 1 : 0,
        borderBottomColor: color.borderSubtle,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? (value ? `${label}, ${value}` : label)}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 52,
          flexDirection: "row",
          alignItems: "center",
          gap: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        })}
      >
        <Icon name={icon} size="xs" color={contentColor} />
        <Text variant="body" color={contentColor} style={{ flex: 1 }}>
          {label}
        </Text>
        {value ? (
          <Text variant="callout" color="textSecondary" numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {destructive ? null : <Icon name="chevron-right" size="sm" color="textSecondary" />}
      </Pressable>
    </View>
  );
}

export type { SettingsRowProps } from "./types";
