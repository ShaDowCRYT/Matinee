import React from "react";
import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../../theme/useTheme";
import type { PosterFadeProps } from "./types";

export function PosterFade({ height = 96 }: PosterFadeProps) {
  const { color } = useTheme();
  return (
    <LinearGradient
      colors={["transparent", color.bg]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={[styles.fade, { height }]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0, bottom: 0 },
});

export type { PosterFadeProps } from "./types";
