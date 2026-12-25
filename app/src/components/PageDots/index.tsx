import React from "react";
import { View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import type { PageDotsProps } from "./types";

export function PageDots({ count, activeIndex }: PageDotsProps) {
  const { color } = useTheme();
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.xxs + tokens.space.xxs / 2 }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={{
            width: index === activeIndex ? 22 : 8,
            height: 8,
            borderRadius: tokens.radius.full,
            backgroundColor: index === activeIndex ? color.accentDefault : color.borderStrong,
          }}
        />
      ))}
    </View>
  );
}

export type { PageDotsProps } from "./types";
