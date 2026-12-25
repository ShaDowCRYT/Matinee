import React from "react";
import { ScrollView, View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Text } from "../Text";
import type { TickerProps } from "./types";

function Dot({ color }: { color: string }) {
  return (
    <View
      style={{ width: tokens.space.xxs, height: tokens.space.xxs, borderRadius: tokens.radius.full, backgroundColor: color }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export function Ticker({ titles = [] }: TickerProps) {
  const { color } = useTheme();
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: color.borderSubtle,
        paddingVertical: tokens.space.xs + tokens.space.xxs / 2,
        paddingLeft: tokens.space.lg,
      }}
      accessibilityLabel={titles.length ? `Now showing: ${titles.join(", ")}` : "Now showing"}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} scrollEnabled={titles.length > 0}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.sm, paddingRight: tokens.space.lg }}>
          <Text variant="overline" color="textAccent">NOW SHOWING</Text>
          {titles.map((title, index) => (
            <View key={`${title}-${index}`} style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.sm }}>
              <Dot color={color.accentDefault} />
              <Text variant="caption" color="textSecondary" numberOfLines={1}>{title}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export type { TickerProps } from "./types";
