import { afterEach, describe, expect, it, vi } from "vitest";

import { formatRemaining, remainingMs, serverOffsetMs } from "./serverClock";

describe("serverClock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("computes positive offset when server is ahead of client", () => {
    const nowMs = Date.parse("2026-12-27T10:00:00.000Z");
    const offset = serverOffsetMs("2026-12-27T10:00:05.000Z", nowMs);
    expect(offset).toBe(5000);
    expect(remainingMs("2026-12-27T10:00:30.000Z", nowMs, offset)).toBe(25000);
  });

  it("computes negative offset when server is behind client", () => {
    const nowMs = Date.parse("2026-12-27T10:00:10.000Z");
    const offset = serverOffsetMs("2026-12-27T10:00:00.000Z", nowMs);
    expect(offset).toBe(-10000);
    expect(remainingMs("2026-12-27T10:00:30.000Z", nowMs, offset)).toBe(30000);
  });

  it("clamps remaining to zero at expiry", () => {
    const nowMs = Date.parse("2026-12-27T10:00:30.000Z");
    const offset = serverOffsetMs("2026-12-27T10:00:30.000Z", nowMs);
    expect(remainingMs("2026-12-27T10:00:10.000Z", nowMs, offset)).toBe(0);
  });

  it("formats remaining as mm:ss and rounds up partial seconds", () => {
    expect(formatRemaining(0)).toBe("00:00");
    expect(formatRemaining(1000)).toBe("00:01");
    expect(formatRemaining(1001)).toBe("00:02");
    expect(formatRemaining(119000)).toBe("01:59");
  });

  it("handles a changing clock via fake timers", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    const offset = serverOffsetMs("2026-12-27T10:00:02.000Z", Date.now()); // server 2s ahead
    expect(remainingMs("2026-12-27T10:01:02.000Z", Date.now(), offset)).toBe(60000);
    vi.advanceTimersByTime(30000);
    expect(remainingMs("2026-12-27T10:01:02.000Z", Date.now(), offset)).toBe(30000);
  });
});
