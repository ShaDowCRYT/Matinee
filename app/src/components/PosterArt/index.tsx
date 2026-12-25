import React from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import type { PosterArtProps } from "./types";

export function PosterArt({ kind, width, height, style }: PosterArtProps) {
  const { color } = useTheme();
  const fill = kind === "sun" ? color.accentDefault : kind === "moon" ? color.statusInfo : color.statusError;
  const base = kind === "sun" ? color.surfaceRaised : kind === "moon" ? color.surface : color.surfaceRaised;
  const line = kind === "sun" ? color.textAccent : kind === "moon" ? color.statusInfo : color.textAccent;

  return (
    <View
      style={[{ width, height, borderRadius: tokens.radius.lg, backgroundColor: base, overflow: "hidden" }, style]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Rect x={0} y={0} width={width} height={height} fill={base} />
        {kind === "sun" ? (
          <>
            <Circle cx={width / 2} cy={height * 0.42} r={width * 0.24} fill={fill} />
            <Path
              d={`M 0 ${height * 0.72} Q ${width / 2} ${height * 0.58} ${width} ${height * 0.72} L ${width} ${height} L 0 ${height} Z`}
              fill={color.bg}
              opacity={0.7}
            />
            <Rect x={width * 0.16} y={height * 0.82} width={width * 0.68} height={2} fill={line} opacity={0.5} />
          </>
        ) : kind === "moon" ? (
          <>
            <Circle cx={width * 0.55} cy={height * 0.38} r={width * 0.22} fill={fill} />
            <Circle cx={width * 0.65} cy={height * 0.33} r={width * 0.19} fill={base} />
            <Circle cx={width * 0.24} cy={height * 0.2} r={2} fill={color.textPrimary} opacity={0.6} />
            <Circle cx={width * 0.78} cy={height * 0.62} r={2} fill={color.textPrimary} opacity={0.4} />
            <Path d={`M 0 ${height * 0.78} L ${width} ${height * 0.7} L ${width} ${height} L 0 ${height} Z`} fill={color.bg} opacity={0.65} />
          </>
        ) : (
          <>
            <Circle cx={width * 0.5} cy={height * 0.46} r={width * 0.28} fill={fill} opacity={0.85} />
            <Path
              d={`M ${width * 0.15} ${height * 0.85} Q ${width * 0.5} ${height * 0.25} ${width * 0.85} ${height * 0.85} Z`}
              fill={color.accentDefault}
              opacity={0.75}
            />
            <Rect x={width * 0.2} y={height * 0.88} width={width * 0.6} height={2} fill={line} opacity={0.5} />
          </>
        )}
      </Svg>
    </View>
  );
}

export type { PosterArtProps, PosterArtKind } from "./types";
