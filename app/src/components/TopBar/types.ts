import type { ReactNode } from "react";

export type TopBarProps = {
  title?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightLabel?: string;
  right?: ReactNode;
  accessibilityLabel?: string;
};
