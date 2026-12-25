import { describe, expect, it } from "vitest";

import { ApiError, errorTable, mapApiError, NetworkError, readApiFailure, TimeoutError } from "./errors";
import { fakeResponse } from "../test/fakes";

const SERVER_CODES = [
  "INVALID_CREDENTIALS",
  "EMAIL_TAKEN",
  "RATE_LIMITED",
  "RATE_LIMIT_UNAVAILABLE",
  "INVALID_REQUEST",
  "SEAT_TAKEN",
  "SEAT_SOLD",
  "HOLD_LIMIT",
  "HOLD_EXPIRED",
  "NOT_ADMITTED",
  "HOLDS_UNAVAILABLE",
  "WAITING_ROOM_UNAVAILABLE",
  "SERVER_BUSY",
  "SHOWTIME_NOT_FOUND",
  "SHOWTIME_CANCELLED",
  "SHOWTIME_CLOSED",
  "SEAT_NOT_FOUND",
  "MOVIE_NOT_FOUND",
  "TMDB_UNAVAILABLE",
  "ORDER_IN_PROGRESS",
  "ORDER_NOT_CANCELLABLE",
  "IDEMPOTENCY_KEY_REQUIRED",
  "IDEMPOTENCY_KEY_REUSED",
  "PAYMENT_PROVIDER_UNAVAILABLE",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "INTERNAL_ERROR",
  "INVALID_REFRESH_TOKEN",
] as const;

describe("error table", () => {
  it("covers every code the server can return with non-empty copy", () => {
    for (const code of SERVER_CODES) {
      const entry = errorTable[code];
      expect(entry, `missing ${code}`).toBeDefined();
      expect(entry.copy.length, `empty copy for ${code}`).toBeGreaterThan(0);
      expect(["field", "toast", "busy", "offline", "fatal"]).toContain(entry.kind);
    }
  });

  it("never puts exclamation marks, raw codes, stack traces, emails or tokens in copy", () => {
    for (const [code, entry] of Object.entries(errorTable)) {
      expect(entry.copy).not.toContain("!");
      expect(entry.copy).not.toContain(code);
      expect(entry.copy).not.toMatch(/@/);
      expect(entry.copy.toLowerCase()).not.toContain("token");
    }
  });

  it("maps 429 copy from Retry-After rounded up to minutes", () => {
    const error = new ApiError(429, "RATE_LIMITED", undefined, 121);
    const mapped = mapApiError(error);
    expect(mapped.copy).toBe("Too many attempts. Try again in 3 minutes.");
    expect(mapped.kind).toBe("busy");
  });

  it("maps network and timeout errors to offline", () => {
    expect(mapApiError(new NetworkError()).kind).toBe("offline");
    expect(mapApiError(new TimeoutError()).kind).toBe("offline");
  });

  it("reads an error code and Retry-After from a response", async () => {
    const error = await readApiFailure(
      fakeResponse({ status: 429, body: { code: "RATE_LIMITED" }, retryAfter: "90" }),
    );
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.retryAfterSeconds).toBe(90);
  });
});
