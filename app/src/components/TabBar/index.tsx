import React from "react";
import { Pressable, View } from "react-native";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Icon } from "../Icon";
import type { IconName } from "../Icon/types";
import { Text } from "../Text";
import type { TabBarProps, TabKey } from "./types";

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "home", label: "Home", icon: "home" },
  { key: "search", label: "Search", icon: "search" },
  { key: "tickets", label: "Tickets", icon: "ticket" },
  { key: "account", label: "Account", icon: "user" },
];

export function TabBar({ activeKey, onSelect }: TabBarProps) {
  const { color } = useTheme();
  return (
    <View
      style={{
        height: tokens.space["3xl"] + tokens.space.xxs * 7,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-around",
        borderTopWidth: 1,
        borderColor: color.borderSubtle,
        backgroundColor: color.bg,
      }}
    >
      {TABS.map((tab) => {
        const active = tab.key === activeKey;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(tab.key)}
            style={{ width: 80, height: 52, alignItems: "center", justifyContent: "center", gap: tokens.space.xxs }}
          >
            <Icon name={tab.icon} size="sm" color={active ? "textAccent" : "textSecondary"} accessibilityLabel={tab.label} />
            <Text variant={active ? "captionSemiBold" : "caption"} color={active ? "textAccent" : "textSecondary"}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export type { TabBarProps, TabKey } from "./types";
