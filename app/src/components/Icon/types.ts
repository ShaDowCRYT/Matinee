import type { tokens } from "../../theme/tokens";

export type IconName =
  | "search" | "check" | "close" | "clock" | "eye" | "eye-off" | "alert" | "wifi-off"
  | "chevron-left" | "chevron-right" | "star" | "ticket" | "film" | "home" | "user"
  | "wheelchair" | "info" | "check-circle" | "sliders" | "log-out";

export type IconProps = {
  name: IconName;
  size?: "xs" | "sm" | "md" | "lg";
  color?: keyof typeof tokens.color.dark;
  accessibilityLabel?: string;
};
