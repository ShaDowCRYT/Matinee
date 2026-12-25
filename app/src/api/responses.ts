// Copied from rota: app/src/api/responses.ts (9eb0544). Changes: removed reason parsing (not used by Matinee); throws ApiError with status/code/message shape.
import type { FetchResponse } from "./types";

import { ApiError, readApiFailure } from "./errors";

export async function ensureOk(
  response: FetchResponse,
  endpoint?: string,
  method?: string,
): Promise<void> {
  if (!response.ok) {
    throw await readApiFailure(response, endpoint, method);
  }
}

export function parseRetryAfter(response: FetchResponse): number | undefined {
  const value = response.headers.get("Retry-After");
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

export async function parseJson(response: FetchResponse): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ApiError(response.status, "UNKNOWN_ERROR");
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
