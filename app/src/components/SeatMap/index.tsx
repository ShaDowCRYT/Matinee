import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import { Seat } from "../Seat";
import { SeatLegend } from "../SeatLegend";
import { buildSeatGrid, nextSelection, seatLabel } from "./seatMap.logic";
import type { SeatItem, SeatMapProps, SeatState } from "./types";
import { haptic } from "../../lib/haptics";

const SEAT = 28;
const GAP = tokens.space.xxs;

export function SeatMap({ seats, seatStates, selectedIds, onToggleSeat, maxSelectable }: SeatMapProps) {
  const { color } = useTheme();
  const { width } = useWindowDimensions();
  const grid = useMemo(() => buildSeatGrid(seats), [seats]);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (mounted) setReduceMotion(v); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => { scale.value = Math.min(2.5, Math.max(1, savedScale.value * e.scale)); })
    .onEnd(() => { savedScale.value = scale.value; });

  const pan = Gesture.Pan()
    .onBegin(() => { startX.value = tx.value; startY.value = ty.value; })
    .onUpdate((e) => { tx.value = startX.value + e.translationX; ty.value = startY.value + e.translationY; });

  const doubleTap = Gesture.Tap().numberOfTaps(2).onEnd(() => {
    const next = scale.value > 1.2 ? 1 : 2;
    scale.value = withTiming(next, { duration: tokens.motion.base });
    savedScale.value = next;
    if (next === 1) { tx.value = withTiming(0, { duration: tokens.motion.base }); ty.value = withTiming(0, { duration: tokens.motion.base }); }
  });

  const gesture = Gesture.Simultaneous(doubleTap, Gesture.Simultaneous(pinch, pan));
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }] }));

  const onToggle = useCallback((seatId: string) => {
    const st = seatStates[seatId] ?? "available";
    if (st === "sold" || st === "held") {
      void haptic("warning", reduceMotion);
      return;
    }
    const next = nextSelection(selectedIds, seatId, maxSelectable);
    if (next === selectedIds) return;
    void haptic("selection", reduceMotion);
    onToggleSeat(seatId);
  }, [seatStates, selectedIds, maxSelectable, onToggleSeat, reduceMotion]);

  return (
    <View>
      <View style={styles.screenWrap}>
        <View style={[styles.screenArc, { borderColor: color.borderStrong }]} />
        <Text variant="caption" color="textSecondary" align="center">Screen this way</Text>
      </View>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[{ alignSelf: "center", minWidth: Math.min(width - tokens.space.lg * 2, grid.cols * (SEAT + GAP)) }, animatedStyle]}>
          {grid.rows.map((row) => (
            <RowView key={row} row={row} cells={grid.cellsByRow[row]} seatStates={seatStates} selectedIds={selectedIds} onToggle={onToggle} />
          ))}
        </Animated.View>
      </GestureDetector>
      <View style={{ marginTop: tokens.space.lg }}>
        <SeatLegend />
      </View>
    </View>
  );
}

type RowViewProps = { row: string; cells: (SeatItem | null)[]; seatStates: SeatMapProps["seatStates"]; selectedIds: string[]; onToggle: (id: string) => void; };

const RowView = memo(function RowView({ row, cells, seatStates, selectedIds, onToggle }: RowViewProps) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}><Text variant="caption" color="textSecondary">{row}</Text></View>
      <View style={styles.seats}>
        {cells.map((cell, idx) => {
          if (!cell) return <View key={`gap-${row}-${idx}`} style={styles.gap} />;
          const st = seatStates[cell.id] ?? "available";
          const selected = selectedIds.includes(cell.id) || st === "heldByMe";
          return <SeatCellMemo key={cell.id} cell={cell} state={st} selected={selected} onToggle={onToggle} />;
        })}
      </View>
      <View style={styles.rowLabel}><Text variant="caption" color="textSecondary">{row}</Text></View>
    </View>
  );
});

type SeatCellMemoProps = { cell: SeatItem; state: SeatState; selected: boolean; onToggle: (id: string) => void; };
const SeatCellMemo = memo(function SeatCellMemo({ cell, state, selected, onToggle }: SeatCellMemoProps) {
  const visualState = state === "heldByMe" ? "available" : state;
  const isSelected = selected || state === "heldByMe";
  return (
    <View style={styles.seatWrap}>
      <Seat id={cell.id} rowLabel={cell.rowLabel} seatNumber={cell.seatNumber} type={cell.type} state={visualState} selected={isSelected} onPress={onToggle} disabled={state === "sold" || state === "held"} />
    </View>
  );
}, (a, b) => a.cell.id === b.cell.id && a.state === b.state && a.selected === b.selected && a.onToggle === b.onToggle);

const styles = StyleSheet.create({
  screenWrap: { alignItems: "center", marginBottom: tokens.space.lg },
  screenArc: { width: 180, height: tokens.space.sm, borderTopWidth: 2, borderLeftWidth: 2, borderRightWidth: 2, borderTopLeftRadius: 120, borderTopRightRadius: 120, marginBottom: tokens.space.xs },
  row: { flexDirection: "row", alignItems: "center", marginBottom: GAP },
  rowLabel: { width: 20, alignItems: "center" },
  seats: { flexDirection: "row", gap: GAP },
  seatWrap: { width: SEAT, height: SEAT },
  gap: { width: SEAT, height: SEAT },
});

export type { SeatMapProps } from "./types";
