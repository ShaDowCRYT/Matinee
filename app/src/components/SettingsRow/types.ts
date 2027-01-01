import type { IconName } from "../Icon/types";

export type SettingsRowProps = {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
  showDivider?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
};
