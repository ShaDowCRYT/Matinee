export type ToastType = "success" | "error" | "info";
export type ToastAction = { label: string; onPress: () => void; accessibilityLabel?: string };
export type ToastMessage = { id: string; type: ToastType; message: string; action?: ToastAction; durationMs?: number };
export type ToastContextValue = { show: (toast: Omit<ToastMessage, "id">) => void; dismiss: (id: string) => void; };
