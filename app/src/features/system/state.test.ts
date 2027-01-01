import { describe, expect, it } from "vitest";

import { ApiError, NetworkError, TimeoutError } from "../../api/errors";
import {
  autoRetryDelayMs,
  DEFAULT_RETRY_SECONDS,
  retryCountdownLabel,
  retrySecondsFromError,
  systemStateFromError,
  SYSTEM_TITLES,
} from "./state";

describe("system state mapping", () => {
  it("maps 429 and 503 errors to busy with Retry-After seconds", () => {
    expect(systemStateFromError(new ApiError(429, "RATE_LIMITED", undefined, 7))).toMatchObject({
      kind: "busy",
      retryAfterSeconds: 7,
    });
    expect(systemStateFromError(new ApiError(503, "SERVER_BUSY", undefined, 12))).toMatchObject({
      kind: "busy",
      retryAfterSeconds: 12,
    });
  });

  it("uses five seconds when a busy error has no Retry-After", () => {
    expect(systemStateFromError(new ApiError(503, "SERVER_BUSY")).retryAfterSeconds).toBe(
      DEFAULT_RETRY_SECONDS,
    );
    expect(retrySecondsFromError(new ApiError(429, "RATE_LIMITED"))).toBe(5);
  });

  it("maps network and timeout failures to offline and other failures to error", () => {
    expect(systemStateFromError(new NetworkError()).kind).toBe("offline");
    expect(systemStateFromError(new TimeoutError()).kind).toBe("offline");
    expect(systemStateFromError(new ApiError(500, "INTERNAL_ERROR"))).toMatchObject({
      kind: "error",
      isFatal: true,
    });
    expect(systemStateFromError(new Error("unknown")).kind).toBe("error");
  });

  it("formats countdown copy and auto-retry delay from seconds", () => {
    expect(retryCountdownLabel(5)).toBe("Retrying in 5 s");
    expect(retryCountdownLabel(0)).toBe("Retrying in 0 s");
    expect(autoRetryDelayMs(7)).toBe(7000);
    expect(autoRetryDelayMs(undefined)).toBe(5000);
    expect(SYSTEM_TITLES).toEqual({
      busy: "It is busy right now",
      offline: "You are offline",
      error: "Something went wrong",
    });
  });
});
