import React from "react";
import { Text as RNText, TextStyle } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import type { TextProps } from "./types";

export function Text({ variant = "body", color = "textPrimary", align, style, maxFontSizeMultiplier = 1.4, ...rest }: TextProps) {
  const { color: themeColor } = useTheme();
  const scale = tokens.type[variant];
  return (
    <RNText
      {...rest}
      allowFontScaling
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        { color: themeColor[color], textAlign: align },
        scale as TextStyle,
        style,
      ]}
    />
  );
}

export type { TextProps } from "./types";
