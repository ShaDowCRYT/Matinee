import type { ViewStyle } from "react-native";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "medium" | "small";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  style?: ViewStyle;
};
