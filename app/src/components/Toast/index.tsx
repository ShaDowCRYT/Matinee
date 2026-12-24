import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Icon } from "../Icon";
import { Text } from "../Text";
import type { ToastAction, ToastContextValue, ToastMessage, ToastType } from "./types";

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const queueRef = useRef<ToastMessage[]>([]);
  const [current, setCurrent] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback((id: string) => {
    setCurrent((c) => (c?.id === id ? null : c));
    queueRef.current = queueRef.current.filter((t) => t.id !== id);
  }, []);

  const show = useCallback((toast: Omit<ToastMessage, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const msg: ToastMessage = { durationMs: 4000, ...toast, id };
    AccessibilityInfo.announceForAccessibility?.(msg.message);
    setCurrent((prev) => {
      if (!prev) return msg;
      queueRef.current = [...queueRef.current, msg];
      return prev;
    });
  }, []);

  const dismissCurrent = useCallback(() => {
    const q = queueRef.current;
    if (q.length === 0) { setCurrent(null); return; }
    const [next, ...rest] = q;
    queueRef.current = rest;
    setCurrent(next);
  }, []);

  useEffect(() => {
    if (!current) return;
    if (timer.current) clearTimeout(timer.current);
    const sticky = current.type === "error" && !!current.action;
    if (!sticky) {
      timer.current = setTimeout(() => setCurrent(null), current.durationMs ?? 4000);
    }
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [current]);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toast={current} onDismiss={dismissCurrent} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) return { show: () => undefined, dismiss: () => undefined };
  return ctx;
}

function ToastViewport({ toast, onDismiss }: { toast: ToastMessage | null; onDismiss: () => void }) {
  const { color } = useTheme();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  const tone = toneFor(toast.type, color);
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: tokens.space.md, right: tokens.space.md, bottom: insets.bottom + tokens.space.lg }}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.sm, backgroundColor: color.surfaceRaised, borderColor: tone, borderWidth: 1, borderRadius: tokens.radius.md, padding: tokens.space.md, shadowColor: tokens.elevation.toast.color, shadowOpacity: tokens.elevation.toast.opacity, shadowRadius: tokens.elevation.toast.blur, shadowOffset: { width: 0, height: tokens.elevation.toast.offsetY }, elevation: 6 }}>
        <Icon name={iconFor(toast.type)} color={toneKey(toast.type)} accessibilityLabel={toast.type} />
        <View style={{ flex: 1 }}>
          <Text variant="callout" color="textPrimary">{toast.message}</Text>
        </View>
        {toast.action ? <ActionButton action={toast.action} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss notification" onPress={onDismiss} hitSlop={8} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" color="textSecondary" />
        </Pressable>
      </View>
    </View>
  );
}

function ActionButton({ action }: { action: ToastAction }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={action.accessibilityLabel ?? action.label} onPress={action.onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: tokens.space.xs }}>
      <Text variant="callout" color="textAccent">{action.label}</Text>
    </Pressable>
  );
}

function toneFor(type: ToastType, color: ReturnType<typeof useTheme>["color"]) {
  return type === "success" ? color.statusSuccess : type === "error" ? color.statusError : color.statusInfo;
}
function toneKey(type: ToastType) { return type === "success" ? "statusSuccess" : type === "error" ? "statusError" : "statusInfo"; }
function iconFor(type: ToastType) { return type === "success" ? "check-circle" : type === "error" ? "alert" : "info"; }

export type { ToastMessage, ToastType, ToastContextValue } from "./types";
