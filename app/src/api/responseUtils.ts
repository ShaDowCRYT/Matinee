// Copied from rota: app/src/api/responses.ts (9eb0544). Changes: extracted parseRetryAfter and isRecord to break the require cycle with errors.ts.
import type { FetchResponse } from "./types";

export function parseRetryAfter(response: FetchResponse): number | undefined {
  const value = response.headers.get("Retry-After");
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
