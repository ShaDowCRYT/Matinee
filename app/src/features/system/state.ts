import { ApiError, mapApiError } from "../../api/errors";

export type SystemStateKind = "busy" | "offline" | "error";

export type SystemErrorState = {
  kind: SystemStateKind;
  copy: string;
  code: string;
  isFatal: boolean;
  retryAfterSeconds?: number;
};

export const DEFAULT_RETRY_SECONDS = 5;

export const SYSTEM_TITLES: Record<SystemStateKind, string> = {
  busy: "It is busy right now",
  offline: "You are offline",
  error: "Something went wrong",
};

export function systemStateFromError(error: unknown): SystemErrorState {
  const mapped = mapApiError(error);
  const kind: SystemStateKind =
    mapped.kind === "busy" ? "busy" : mapped.kind === "offline" ? "offline" : "error";
  const retryAfterSeconds =
    kind === "busy"
      ? retrySecondsFromError(error, mapped.retryAfterSeconds)
      : undefined;
  return {
    kind,
    copy: mapped.copy,
    code: mapped.code,
    isFatal: mapped.kind === "fatal",
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  };
}

export function retrySecondsFromError(
  error: unknown,
  mappedSeconds?: number,
): number {
  const raw =
    error instanceof ApiError && typeof error.retryAfterSeconds === "number"
      ? error.retryAfterSeconds
      : mappedSeconds;
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_RETRY_SECONDS;
  }
  return Math.max(1, Math.ceil(raw));
}

export function retryCountdownLabel(seconds: number): string {
  return `Retrying in ${Math.max(0, Math.ceil(seconds))} s`;
}

export function autoRetryDelayMs(retryAfterSeconds?: number): number {
  const seconds =
    retryAfterSeconds === undefined || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0
      ? DEFAULT_RETRY_SECONDS
      : Math.max(1, Math.ceil(retryAfterSeconds));
  return seconds * 1000;
}
