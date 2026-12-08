// Copied from rota: app/src/api/client.ts (9eb0544). Changes: health endpoint is GET /health and dependency states are "ok" | "unavailable"; getHealthReady renamed to getHealth.
import Constants from "expo-constants";

import { ApiUrlError, resolveApiUrl } from "./apiUrl";

export type DependencyStatus = "ok" | "unavailable";
export type HealthStatus = "ok" | "error";

export type HealthResponse = {
  status: HealthStatus;
  database: DependencyStatus;
  redis: DependencyStatus;
};

export type ApiErrorKind = "unreachable" | "timeout" | "service_unavailable" | "unknown";

export class ApiError extends Error {
  kind: ApiErrorKind;
  details?: HealthResponse;

  constructor(kind: ApiErrorKind, message: string, details?: HealthResponse) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.details = details;
  }
}

export const REQUEST_TIMEOUT_MS = 10000;

export function getApiUrl(): string {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL;
  const isDev = typeof __DEV__ !== "undefined" && __DEV__;
  const hostUri = Constants.expoConfig?.hostUri ?? undefined;

  try {
    return resolveApiUrl({ configuredUrl, isDev, hostUri });
  } catch (error) {
    if (!(error instanceof ApiUrlError)) {
      throw error;
    }
    if (isDev) {
      console.warn("No API URL configured. Set EXPO_PUBLIC_API_URL or connect to Metro.");
    }
    throw new ApiError("unreachable", error.message);
  }
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers = new Headers(init.headers);
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }
    return await fetch(`${getApiUrl()}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError("timeout", "Request timed out.");
    }
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError("unreachable", "Server unreachable.");
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await apiFetch("/health", { method: "GET" });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (isHealthResponse(data)) {
    if (!response.ok || data.status !== "ok") {
      throw new ApiError("service_unavailable", "Service unavailable.", data);
    }
    return data;
  }

  throw new ApiError("unknown", "Invalid server response.");
}

function isHealthResponse(value: unknown): value is HealthResponse {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    (v.status === "ok" || v.status === "error") &&
    isDependencyStatus(v.database) &&
    isDependencyStatus(v.redis)
  );
}

function isDependencyStatus(value: unknown): value is DependencyStatus {
  return value === "ok" || value === "unavailable";
}
