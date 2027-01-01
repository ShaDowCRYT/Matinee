import React from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import { Icon } from "../Icon";
import { Button } from "../Button";
import type { EmptyStateProps } from "./types";

export function EmptyState({ type, title, body, actionLabel, onAction, actionVariant = "secondary", caption, accessibilityLabel }: EmptyStateProps) {
  const { color } = useTheme();
  const icon = type === "error" ? "alert" : type === "offline" ? "wifi-off" : type === "busy" ? "clock" : "film";
  return (
    <View accessibilityLabel={accessibilityLabel ?? title} style={{ alignItems: "center", padding: tokens.space.xl }}>
      <View style={{ width: 72, height: 72, borderRadius: tokens.radius.full, backgroundColor: color.surfaceRaised, alignItems: "center", justifyContent: "center", marginBottom: tokens.space.lg }}>
        <Icon name={icon} size="lg" color="textSecondary" />
      </View>
      <Text variant="title2" align="center">{title}</Text>
      <Text variant="body" color="textSecondary" align="center" style={{ marginTop: tokens.space.sm }}>{body}</Text>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} accessibilityLabel={actionLabel} variant={actionVariant} style={{ marginTop: tokens.space.lg }} /> : null}
      {caption ? <Text variant="caption" color="textSecondary" align="center" style={{ marginTop: tokens.space.sm }}>{caption}</Text> : null}
    </View>
  );
}

export type { EmptyStateProps } from "./types";
