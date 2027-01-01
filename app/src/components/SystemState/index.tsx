import React, { useEffect, useRef, useState } from "react";

import {
  DEFAULT_RETRY_SECONDS,
  retryCountdownLabel,
  SYSTEM_TITLES,
  systemStateFromError,
  type SystemStateKind,
} from "../../features/system/state";
import { EmptyState } from "../EmptyState";
import type { SystemStateProps } from "./types";

function initialSeconds(kind: SystemStateKind, explicit?: number, derived?: number): number {
  if (kind !== "busy") return 0;
  const value = explicit ?? derived ?? DEFAULT_RETRY_SECONDS;
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_RETRY_SECONDS;
  return Math.max(1, Math.ceil(value));
}

type BodyProps = {
  kind: SystemStateKind;
  fatal: boolean;
  seconds: number;
  title: string;
  body: string;
  onRetry: () => void;
  onCountdownEnd: () => void;
  fatalAction?: { label: string; onPress: () => void };
  accessibilityLabel?: string;
};

function SystemStateBody({
  kind,
  fatal,
  seconds,
  title,
  body,
  onRetry,
  onCountdownEnd,
  fatalAction,
  accessibilityLabel,
}: BodyProps) {
  const [remaining, setRemaining] = useState(seconds);
  const callbacksRef = useRef({ onRetry, onCountdownEnd });
  useEffect(() => {
    callbacksRef.current = { onRetry, onCountdownEnd };
  }, [onRetry, onCountdownEnd]);

  useEffect(() => {
    if (kind !== "busy" || fatal) return undefined;
    let current = seconds;
    const timer = setInterval(() => {
      current -= 1;
      if (current <= 0) {
        clearInterval(timer);
        setRemaining(0);
        callbacksRef.current.onCountdownEnd();
        callbacksRef.current.onRetry();
        return;
      }
      setRemaining(current);
    }, 1000);
    return () => clearInterval(timer);
  }, [kind, fatal, seconds]);

  if (fatal && fatalAction) {
    return (
      <EmptyState
        type="error"
        title={title}
        body={body}
        actionLabel={fatalAction.label}
        onAction={fatalAction.onPress}
        actionVariant="primary"
        accessibilityLabel={accessibilityLabel ?? title}
      />
    );
  }

  const busy = kind === "busy";
  return (
    <EmptyState
      type={kind}
      title={title}
      body={body}
      actionLabel={busy ? "Retry now" : "Try again"}
      onAction={onRetry}
      actionVariant="primary"
      caption={busy ? retryCountdownLabel(remaining) : undefined}
      accessibilityLabel={accessibilityLabel ?? title}
    />
  );
}

export function SystemState({
  error,
  kind: kindOverride,
  title,
  body,
  busyTitle,
  offlineTitle,
  errorTitle,
  busyBody,
  offlineBody,
  errorBody,
  retryAfterSeconds,
  onRetry,
  fatalAction,
  accessibilityLabel,
}: SystemStateProps) {
  const [cycle, setCycle] = useState(0);
  const derived = error === undefined ? undefined : systemStateFromError(error);
  const kind: SystemStateKind = derived?.kind ?? kindOverride ?? "error";
  const fatal = derived?.isFatal ?? false;
  const seconds = initialSeconds(kind, retryAfterSeconds, derived?.retryAfterSeconds);

  const kindTitle =
    kind === "busy" ? busyTitle : kind === "offline" ? offlineTitle : errorTitle;
  const kindBody =
    kind === "busy" ? busyBody : kind === "offline" ? offlineBody : errorBody;
  const resolvedTitle = kindTitle ?? title ?? SYSTEM_TITLES[kind];
  const resolvedBody =
    kindBody ??
    body ??
    derived?.copy ??
    (kind === "busy"
      ? "Lots of people are booking right now. Try again soon."
      : kind === "offline"
        ? "Check your connection and try again."
        : "Something went wrong. Try again.");

  const resetKey = `${cycle}:${kind}:${fatal ? "fatal" : "normal"}:${seconds}:${derived?.code ?? "manual"}`;

  return (
    <SystemStateBody
      key={resetKey}
      kind={kind}
      fatal={fatal}
      seconds={seconds}
      title={resolvedTitle}
      body={resolvedBody}
      onRetry={onRetry}
      onCountdownEnd={() => setCycle((value) => value + 1)}
      fatalAction={fatalAction}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

export type { SystemStateProps } from "./types";
