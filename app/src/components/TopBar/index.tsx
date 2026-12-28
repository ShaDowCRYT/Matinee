import React from "react";
import { Pressable, View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Icon } from "../Icon";
import { Text } from "../Text";
import type { TopBarProps } from "./types";

export function TopBar({ title, showBack = false, onBack, rightLabel, right, accessibilityLabel }: TopBarProps) {
  const { color } = useTheme();
  return (
    <View
      style={{
        height: tokens.space["3xl"] + tokens.space.xxs,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: tokens.space.lg,
      }}
    >
      <View style={{ minWidth: 44, alignItems: "flex-start" }}>
        {showBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? "Go back"}
            onPress={onBack ?? (() => undefined)}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: tokens.radius.full, backgroundColor: color.surfaceRaised }}
          >
            <Icon name="chevron-left" color="textPrimary" accessibilityLabel="Back" />
          </Pressable>
        ) : null}
      </View>
      {title ? <Text variant="headline" color="textPrimary" style={{ flex: 1, textAlign: "center" }}>{title}</Text> : null}
      <View style={{ minWidth: 44, alignItems: "flex-end" }}>
        {right ?? (rightLabel ? <Text variant="overline" color="textSecondary">{rightLabel}</Text> : null)}
      </View>
    </View>
  );
}

export type { TopBarProps } from "./types";
