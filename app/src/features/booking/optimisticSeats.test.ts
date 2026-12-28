import { afterEach, describe, expect, it, vi } from "vitest";

import type { AvailabilityResult } from "../../api/types";
import { holdErrorOutcome } from "./logic";
import {
  acceptAvailability,
  beginSeatRequest,
  createOptimisticState,
  optimisticSeatStates,
  optimisticSelection,
  settleSeatRequest,
} from "./optimisticSeats";

function availability(overrides: Partial<AvailabilityResult> = {}): AvailabilityResult {
  return {
    showtimeId: "show-1",
    soldSeatIds: [],
    heldSeatIds: ["s2"],
    myHolds: [],
    pollAfterMs: 3000,
    serverTime: "2026-12-27T10:00:00.000Z",
    ...overrides,
  };
}

describe("optimistic seat races", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a) ignores taps on a seat while its hold or release request is in flight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));

    let state = acceptAvailability(createOptimisticState(), availability(), 0);
    const firstAdd = beginSeatRequest(state, "s1", "add");
    expect(firstAdd.accepted).toBe(true);
    state = firstAdd.state;

    vi.advanceTimersByTime(500);
    expect(beginSeatRequest(state, "s1", "add").accepted).toBe(false);
    expect(beginSeatRequest(state, "s1", "remove").accepted).toBe(false);

    state = settleSeatRequest(state, "s1", true, { expiresAt: "2026-12-27T10:10:00.000Z" });
    expect(optimisticSelection(state)).toEqual(["s1"]);

    const firstRemove = beginSeatRequest(state, "s1", "remove");
    expect(firstRemove.accepted).toBe(true);
    state = firstRemove.state;

    vi.advanceTimersByTime(500);
    expect(beginSeatRequest(state, "s1", "remove").accepted).toBe(false);
    expect(beginSeatRequest(state, "s1", "add").accepted).toBe(false);

    state = settleSeatRequest(state, "s1", true);
    expect(optimisticSelection(state)).toEqual([]);
  });

  it("b) does not flicker when an availability poll returns while a hold is in flight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));

    let state = acceptAvailability(createOptimisticState(), availability(), 0);
    const pollEpoch = state.epoch;

    vi.advanceTimersByTime(1000);
    const add = beginSeatRequest(state, "s1", "add");
    expect(add.accepted).toBe(true);
    state = add.state;
    expect(optimisticSeatStates(state).s1).toBe("heldByMe");

    vi.advanceTimersByTime(1000);
    state = acceptAvailability(state, availability({ pollAfterMs: 3000 }), pollEpoch);
    expect(optimisticSelection(state)).toEqual(["s1"]);
    expect(optimisticSeatStates(state).s1).toBe("heldByMe");

    vi.advanceTimersByTime(500);
    state = settleSeatRequest(state, "s1", true, { expiresAt: "2026-12-27T10:10:00.000Z" });
    expect(optimisticSelection(state)).toEqual(["s1"]);
    expect(optimisticSeatStates(state).s1).toBe("heldByMe");

    const fresh = availability({
      myHolds: [{ seatId: "s1", expiresAt: "2026-12-27T10:10:00.000Z" }],
    });
    state = acceptAvailability(state, fresh, state.epoch);
    expect(optimisticSelection(state)).toEqual(["s1"]);
    expect(optimisticSeatStates(state).s1).toBe("heldByMe");
  });

  it("c) ignores a stale availability response requested before the hold succeeded", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));

    let state = acceptAvailability(createOptimisticState(), availability(), 0);
    const staleEpoch = state.epoch;

    vi.advanceTimersByTime(500);
    const add = beginSeatRequest(state, "s1", "add");
    expect(add.accepted).toBe(true);
    state = add.state;

    vi.advanceTimersByTime(500);
    state = settleSeatRequest(state, "s1", true, { expiresAt: "2026-12-27T10:10:00.000Z" });
    expect(state.epoch).toBe(staleEpoch + 1);

    vi.advanceTimersByTime(500);
    const afterStale = acceptAvailability(state, availability(), staleEpoch);
    expect(afterStale).toBe(state);
    expect(optimisticSelection(afterStale)).toEqual(["s1"]);
    expect(optimisticSeatStates(afterStale).s1).toBe("heldByMe");

    const fresh = availability({
      myHolds: [{ seatId: "s1", expiresAt: "2026-12-27T10:10:00.000Z" }],
    });
    state = acceptAvailability(state, fresh, state.epoch);
    expect(optimisticSelection(state)).toEqual(["s1"]);
    expect(optimisticSeatStates(state).s1).toBe("heldByMe");
  });

  it("restores the seat on rollback for every hold error code", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));

    const codes = [
      "SEAT_TAKEN",
      "SEAT_SOLD",
      "HOLD_LIMIT",
      "NOT_ADMITTED",
      "HOLDS_UNAVAILABLE",
      "SERVER_BUSY",
      "RATE_LIMITED",
      "UNKNOWN_ERROR",
    ];

    for (const code of codes) {
      expect(holdErrorOutcome(code).outcome).toBe("rollback");
      let state = acceptAvailability(createOptimisticState(), availability(), 0);
      const started = beginSeatRequest(state, "s1", "add");
      expect(started.accepted).toBe(true);
      state = started.state;
      expect(optimisticSelection(state)).toEqual(["s1"]);
      expect(optimisticSeatStates(state).s1).toBe("heldByMe");

      vi.advanceTimersByTime(100);
      state = settleSeatRequest(state, "s1", false);
      expect(optimisticSelection(state)).toEqual([]);
      expect(optimisticSeatStates(state).s1).toBeUndefined();
      expect(state.inFlight.s1).toBeUndefined();
    }
  });
});
