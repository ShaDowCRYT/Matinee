import React, { memo } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Icon } from "../Icon";
import { Text } from "../Text";
import type { SeatProps, SeatVisualState } from "./types";

function SeatInner({ id, rowLabel, seatNumber, type, state, selected, onPress, disabled }: SeatProps) {
  const { color } = useTheme();
  const visual: SeatVisualState = selected ? "selected" : state === "available" && type === "wheelchair" ? "wheelchair" : state;
  const palette = getPalette(visual, color);
  const label = `Row ${rowLabel}, seat ${seatNumber}${type === "wheelchair" ? ", wheelchair space" : ""}, ${stateLabel(visual)}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || state === "sold" || state === "held", selected: !!selected }}
      disabled={disabled}
      onPress={() => onPress(id)}
      hitSlop={8}
      style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}
    >
      <View style={{ width: 24, height: 24, borderRadius: tokens.radius.xs, borderWidth: visual === "held" ? 1.5 : 1.5, borderColor: palette.border, backgroundColor: palette.fill, borderStyle: visual === "held" ? "dashed" : "solid", alignItems: "center", justifyContent: "center" }}>
        {visual === "selected" ? <Icon name="check" size="sm" color="seatSelectedMark" accessibilityLabel={undefined} /> : null}
        {visual === "sold" ? <Icon name="close" size="sm" color="seatSoldMark" accessibilityLabel={undefined} /> : null}
        {visual === "held" ? <Icon name="clock" size="sm" color="seatHeld" accessibilityLabel={undefined} /> : null}
        {visual === "wheelchair" ? <Icon name="wheelchair" size="sm" color="seatWheelchair" accessibilityLabel={undefined} /> : null}
      </View>
    </Pressable>
  );
}

function stateLabel(state: SeatVisualState) {
  if (state === "selected") return "selected";
  if (state === "held") return "held";
  if (state === "sold") return "sold";
  if (state === "wheelchair") return "wheelchair available";
  return "available";
}

function getPalette(state: SeatVisualState, color: ReturnType<typeof useTheme>["color"]) {
  switch (state) {
    case "selected":
      return { fill: color.seatSelected, border: color.seatSelectedBorder };
    case "held":
      return { fill: "transparent", border: color.seatHeld };
    case "sold":
      return { fill: color.seatSold, border: color.seatSold };
    case "wheelchair":
      return { fill: "transparent", border: color.seatWheelchair };
    default:
      return { fill: "transparent", border: color.seatAvailable };
  }
}

export const Seat = memo(SeatInner);
export type { SeatProps, SeatVisualState } from "./types";
