import type React from "react";
import type { TextInput, TextInputProps } from "react-native";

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
  autoComplete?: TextInputProps["autoComplete"];
  autoFocus?: boolean;
  returnKeyType?: TextInputProps["returnKeyType"];
  onSubmitEditing?: TextInputProps["onSubmitEditing"];
  inputRef?: React.Ref<React.ElementRef<typeof TextInput>>;
};
