import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildSeatStateMap,
  compressSeatLabels,
  earliestExpiresAt,
  formatEstimatedWait,
  holdErrorOutcome,
  selectedIdsFromMyHolds,
  waitingRoomProgress,
} from "./logic";

describe("booking logic", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds seat state map with sold beating held and my holds marked", () => {
    const map = buildSeatStateMap({
      soldSeatIds: ["s1", "s3"],
      heldSeatIds: ["s2", "s3", "s4"],
      myHolds: [
        { seatId: "s4", expiresAt: "2026-12-27T10:10:00.000Z" },
        { seatId: "s5", expiresAt: "2026-12-27T10:09:00.000Z" },
      ],
    });
    expect(map.s1).toBe("sold");
    expect(map.s2).toBe("held");
    expect(map.s3).toBe("sold"); // sold beats held
    expect(map.s4).toBe("heldByMe");
    expect(map.s5).toBe("heldByMe");
    expect(selectedIdsFromMyHolds([{ seatId: "s4", expiresAt: "x" }, { seatId: "s5", expiresAt: "y" }])).toEqual([
      "s4",
      "s5",
    ]);
  });

  it("picks earliest expiry for hold timer", () => {
    expect(earliestExpiresAt([])).toBeNull();
    expect(
      earliestExpiresAt([
        { seatId: "a", expiresAt: "2026-12-27T10:10:00.000Z" },
        { seatId: "b", expiresAt: "2026-12-27T10:05:00.000Z" },
        { seatId: "c", expiresAt: "2026-12-27T10:08:00.000Z" },
      ]),
    ).toBe("2026-12-27T10:05:00.000Z");
  });

  it("compresses seat labels into runs and keeps non-adjacent seats separate", () => {
    const byId = {
      g7: { rowLabel: "G", seatNumber: 7 },
      g8: { rowLabel: "G", seatNumber: 8 },
      g9: { rowLabel: "G", seatNumber: 9 },
      g14: { rowLabel: "G", seatNumber: 14 },
      f2: { rowLabel: "F", seatNumber: 2 },
    };
    expect(compressSeatLabels(["g7", "g8", "g9", "g14"], byId)).toBe("G7 – G9, G14");
    expect(compressSeatLabels(["g14", "g7", "f2"], byId)).toBe("F2, G7, G14");
    expect(compressSeatLabels([], byId)).toBe("");
  });

  it("maps hold errors to rollback actions", () => {
    expect(holdErrorOutcome("SEAT_TAKEN")).toEqual({ outcome: "rollback", kind: "seat-taken" });
    expect(holdErrorOutcome("SEAT_SOLD")).toEqual({ outcome: "rollback", kind: "seat-taken" });
    expect(holdErrorOutcome("HOLD_LIMIT")).toEqual({ outcome: "rollback", kind: "limit" });
    expect(holdErrorOutcome("NOT_ADMITTED")).toEqual({ outcome: "rollback", kind: "not-admitted" });
    expect(holdErrorOutcome("HOLDS_UNAVAILABLE")).toEqual({ outcome: "rollback", kind: "unavailable" });
    expect(holdErrorOutcome("SERVER_BUSY")).toEqual({ outcome: "rollback", kind: "unavailable" });
    expect(holdErrorOutcome("RATE_LIMITED")).toEqual({ outcome: "rollback", kind: "rate-limited" });
    expect(holdErrorOutcome("UNKNOWN_ERROR")).toEqual({ outcome: "rollback", kind: "generic" });
  });

  it("computes waiting room progress and clamps values", () => {
    expect(waitingRoomProgress({ initialPosition: 20, position: 20 })).toBe(0);
    expect(waitingRoomProgress({ initialPosition: 20, position: 10 })).toBe(0.5);
    expect(waitingRoomProgress({ initialPosition: 20, position: 0 })).toBe(1);
    expect(waitingRoomProgress({ initialPosition: null, position: 5 })).toBe(0);
    expect(waitingRoomProgress({ initialPosition: 0, position: 0 })).toBe(0);
  });

  it("formats estimated wait", () => {
    expect(formatEstimatedWait(10)).toBe("Less than a minute left.");
    expect(formatEstimatedWait(59)).toBe("Less than a minute left.");
    expect(formatEstimatedWait(60)).toBe("About 1 minute left.");
    expect(formatEstimatedWait(61)).toBe("About 2 minutes left.");
    expect(formatEstimatedWait(300)).toBe("About 5 minutes left.");
  });
});
