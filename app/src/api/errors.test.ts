import { describe, expect, it } from "vitest";

import { ApiError, errorTable, mapApiError, NetworkError, readApiFailure, TimeoutError } from "./errors";
import { fakeResponse } from "../test/fakes";

const SERVER_CODES = [
  "INVALID_CREDENTIALS",
  "EMAIL_TAKEN",
  "WEAK_PASSWORD",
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

  it("maps 429, 503 and SERVER_BUSY to busy even with unknown codes", () => {
    expect(mapApiError(new ApiError(429, "UNKNOWN_ERROR", undefined, 7))).toMatchObject({
      kind: "busy",
      retryAfterSeconds: 7,
    });
    expect(mapApiError(new ApiError(503, "UNKNOWN_ERROR", undefined, 5))).toMatchObject({
      kind: "busy",
      retryAfterSeconds: 5,
    });
    expect(mapApiError(new ApiError(500, "SERVER_BUSY"))).toMatchObject({
      kind: "busy",
    });
  });

  it("reads an error code and Retry-After from a response", async () => {
    const error = await readApiFailure(
      fakeResponse({ status: 429, body: { code: "RATE_LIMITED" }, retryAfter: "90" }),
    );
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.retryAfterSeconds).toBe(90);
  });

  it("maps every WEAK_PASSWORD reason to its exact copy", async () => {
    const cases = [
      ["TOO_SHORT", "Use at least 10 characters."],
      ["TOO_COMMON", "That password is too common. Try a few unrelated words."],
      ["BREACHED", "That password has appeared in a data breach. Choose a different one."],
      ["CONTAINS_EMAIL", "Your password can't contain your email."],
      ["TOO_SIMPLE", "Make it less predictable. A phrase of a few unrelated words works well."],
    ] as const;

    for (const [reason, copy] of cases) {
      const error = await readApiFailure(
        fakeResponse({ status: 400, body: { error: "Weak password", code: "WEAK_PASSWORD", details: { reasons: [reason] } } }),
      );
      expect(mapApiError(error)).toEqual({
        code: "WEAK_PASSWORD",
        kind: "field",
        copy,
        retryAfterSeconds: undefined,
      });
    }
  });

  it("shows only the first WEAK_PASSWORD reason in priority order", async () => {
    const error = await readApiFailure(
      fakeResponse({
        status: 400,
        body: {
          error: "Weak password",
          code: "WEAK_PASSWORD",
          details: { reasons: ["BREACHED", "TOO_COMMON", "TOO_SIMPLE", "CONTAINS_EMAIL", "TOO_SHORT"] },
        },
      }),
    );
    expect(mapApiError(error).copy).toBe("Use at least 10 characters.");
  });

  it("maps a partial WEAK_PASSWORD reason list by priority", async () => {
    const error = await readApiFailure(
      fakeResponse({
        status: 400,
        body: {
          error: "Weak password",
          code: "WEAK_PASSWORD",
          details: { reasons: ["BREACHED", "TOO_COMMON"] },
        },
      }),
    );
    expect(mapApiError(error).copy).toBe("That password is too common. Try a few unrelated words.");
  });

  it("falls back to the hint copy when WEAK_PASSWORD has no known reasons", async () => {
    const error = await readApiFailure(
      fakeResponse({ status: 400, body: { error: "Weak password", code: "WEAK_PASSWORD" } }),
    );
    expect(mapApiError(error).copy).toBe(errorTable.WEAK_PASSWORD.copy);
    expect(mapApiError(error).kind).toBe("field");
  });
});
