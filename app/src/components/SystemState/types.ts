import type { SystemStateKind } from "../../features/system/state";

export type SystemStateProps = {
  error?: unknown;
  kind?: SystemStateKind;
  title?: string;
  body?: string;
  busyTitle?: string;
  offlineTitle?: string;
  errorTitle?: string;
  busyBody?: string;
  offlineBody?: string;
  errorBody?: string;
  retryAfterSeconds?: number;
  onRetry: () => void;
  fatalAction?: { label: string; onPress: () => void };
  accessibilityLabel?: string;
};
