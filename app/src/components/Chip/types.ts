export type ChipKind = "date" | "time";

export type ChipProps = {
  kind: ChipKind;
  label: string;
  sublabel?: string;
  selected?: boolean;
  disabled?: boolean;
  soldOut?: boolean;
  onPress?: () => void;
  accessibilityLabel: string;
};
