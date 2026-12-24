export type InputKind = "text" | "password" | "search";

export type InputProps = {
  kind?: InputKind;
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  accessibilityLabel: string;
  onClear?: () => void;
};
