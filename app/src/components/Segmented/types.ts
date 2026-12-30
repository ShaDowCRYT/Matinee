export type SegmentedOption<T extends string = string> = {
  key: T;
  label: string;
};

export type SegmentedProps<T extends string = string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
};
