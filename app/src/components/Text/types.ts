import type { TextProps as RNTextProps, TextStyle } from "react-native";
import { tokens } from "../../theme/tokens";

export type TextVariant = keyof typeof tokens.type;
export type TextColor = keyof typeof tokens.color.dark;

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  color?: TextColor;
  align?: TextStyle["textAlign"];
};
