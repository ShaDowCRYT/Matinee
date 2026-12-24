export type EmptyStateType = "empty" | "error" | "offline" | "busy";
export type EmptyStateProps = {
  type: EmptyStateType;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  accessibilityLabel?: string;
};
