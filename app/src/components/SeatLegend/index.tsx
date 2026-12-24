import React from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Icon } from "../Icon";
import { Text } from "../Text";

const items = [
  { key: "available", label: "Available" },
  { key: "selected", label: "Selected" },
  { key: "held", label: "Held" },
  { key: "sold", label: "Sold" },
  { key: "wheelchair", label: "Wheelchair" },
] as const;

export function SeatLegend() {
  const { color } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: tokens.space.md }}>
      {items.map((item) => (
        <View key={item.key} style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.xs }}>
          <Swatch kind={item.key} />
          <Text variant="caption" color="textSecondary">{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

function Swatch({ kind }: { kind: (typeof items)[number]["key"] }) {
  const { color } = useTheme();
  const base = { width: 16, height: 16, borderRadius: tokens.radius.xs, alignItems: "center" as const, justifyContent: "center" as const, borderWidth: 1.5 };
  if (kind === "selected") return <View style={[base, { backgroundColor: color.seatSelected, borderColor: color.seatSelectedBorder }]}><Icon name="check" size="sm" color="seatSelectedMark" /></View>;
  if (kind === "held") return <View style={[base, { backgroundColor: "transparent", borderColor: color.seatHeld, borderStyle: "dashed" }]} />;
  if (kind === "sold") return <View style={[base, { backgroundColor: color.seatSold, borderColor: color.seatSold }]} />;
  if (kind === "wheelchair") return <View style={[base, { backgroundColor: "transparent", borderColor: color.seatWheelchair }]} />;
  return <View style={[base, { backgroundColor: "transparent", borderColor: color.seatAvailable }]} />;
}

export type { SeatLegendProps } from "./types";
