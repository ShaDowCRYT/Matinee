import React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import type { ScreenProps } from "./types";

export function Screen({ children, refreshing = false, onRefresh, scroll = true }: ScreenProps) {
  const { color } = useTheme();
  if (!scroll) return <View style={{ flex: 1, backgroundColor: color.bg }}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }} contentContainerStyle={{ flexGrow: 1, padding: tokens.space.lg, gap: tokens.space.lg }} refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.accentDefault} /> : undefined}>
      {children}
    </ScrollView>
  );
}
export type { ScreenProps } from "./types";
