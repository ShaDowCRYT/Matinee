import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export type CardProps = {
  children: ReactNode;
  variant?: "plain" | "tappable";
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};
