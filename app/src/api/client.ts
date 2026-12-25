// Copied from rota: app/src/api/client.ts (9eb0544). Changes: auth modes, JSON body helper, Idempotency-Key, 15 s timeout, single-flight refresh on 401, Matinee error classes, no console logging.
import Constants from "expo-constants";

import { ApiUrlError, resolveApiUrl } from "./apiUrl";
import { createAuthedFetch, type RefreshResult } from "./authedFetch";
import { NetworkError, TimeoutError } from "./errors";
import type { FetchResponse } from "./types";

export type AuthMode = "none" | "optional" | "required";

export type ApiFetchOptions = Omit<RequestInit, "body"> & {
  auth?: AuthMode;
  json?: unknown;
  idempotencyKey?: string;
  timeoutMs?: number;
};

export type HealthResponse = {
  status: "ok" | "error";
  database: "ok" | "unavailable";
  redis: "ok" | "unavailable";
};

export type ClientHooks = {
  getAccessToken: () => string | null;
  getRefreshToken: () => Promise<string | null>;
  saveRefreshToken: (value: string) => Promise<void>;
  setAccessToken: (accessToken: string) => void;
  clearSession: () => Promise<void> | void;
  refresh: (refreshToken: string) => Promise<RefreshResult>;
  fetcher?: (url: string, init?: RequestInit) => Promise<FetchResponse>;
  apiUrl?: string;
};

export const REQUEST_TIMEOUT_MS = 15000;

let authedEngine: ((path: string, init?: ApiFetchOptions) => Promise<FetchResponse>) | null = null;
let hooks: ClientHooks | null = null;

export function configureApiClient(nextHooks: ClientHooks): void {
  hooks = nextHooks;
  authedEngine = createAuthedFetch({
    fetcher: (path, init) => rawFetch(path, init, nextHooks.fetcher, nextHooks.apiUrl),
    getAccessToken: nextHooks.getAccessToken,
    getRefreshToken: nextHooks.getRefreshToken,
    saveRefreshToken: nextHooks.saveRefreshToken,
    refresh: nextHooks.refresh,
    setAccessToken: nextHooks.setAccessToken,
    clearSession: nextHooks.clearSession,
  });
}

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
    throw new NetworkError();
  }
}

export async function apiFetch(path: string, init: ApiFetchOptions = {}): Promise<FetchResponse> {
  const auth = init.auth ?? "none";
  if (auth === "required") {
    if (!authedEngine) {
      throw new NetworkError();
    }
    return authedEngine(path, init);
  }
  if (auth === "optional" && hooks?.getAccessToken()) {
    if (!authedEngine) {
      throw new NetworkError();
    }
    return authedEngine(path, init);
  }
  return rawFetch(path, init, hooks?.fetcher, hooks?.apiUrl);
}

export async function rawFetch(
  path: string,
  init: ApiFetchOptions = {},
  transport?: (url: string, requestInit?: RequestInit) => Promise<FetchResponse>,
  apiUrl?: string,
): Promise<FetchResponse> {
  const controller = new AbortController();
  const timeoutMs = init.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = new Headers(init.headers);
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }
    if (init.json !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (init.idempotencyKey) {
      headers.set("Idempotency-Key", init.idempotencyKey);
    }
    const fetcher = transport ?? ((url, requestInit) => fetch(url, requestInit));
    return await fetcher(`${apiUrl ?? getApiUrl()}${path}`, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new TimeoutError();
    }
    if (error instanceof NetworkError || error instanceof TimeoutError) {
      throw error;
    }
    throw new NetworkError();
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
      throw new NetworkError();
    }
    return data;
  }
  throw new NetworkError();
}

function isHealthResponse(value: unknown): value is HealthResponse {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    (v.status === "ok" || v.status === "error") &&
    (v.database === "ok" || v.database === "unavailable") &&
    (v.redis === "ok" || v.redis === "unavailable")
  );
}
