import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/errors";
import type { WaitingRoomView } from "../../api/types";
import {
  buildSeatStateMap,
  earliestExpiresAt,
  holdErrorOutcome,
  selectedIdsFromMyHolds,
} from "./logic";
import { createPollController } from "./polling";

describe("NOT_ADMITTED handover while holding seats", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps existing holds when admission expires and restores them on return from the waiting room", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));

    const existingHolds = [
      { seatId: "s1", expiresAt: "2026-12-27T10:10:00.000Z" },
      { seatId: "s2", expiresAt: "2026-12-27T10:09:30.000Z" },
    ];

    const notAdmitted = new ApiError(403, "NOT_ADMITTED");
    const outcome = holdErrorOutcome(notAdmitted.code);
    expect(outcome).toEqual({ outcome: "rollback", kind: "not-admitted" });

    const heldDuringHandover = [...existingHolds];
    expect(selectedIdsFromMyHolds(heldDuringHandover)).toEqual(["s1", "s2"]);

    const statuses: WaitingRoomView[] = [
      { status: "queued", position: 3, estimatedWaitSeconds: 30, pollAfterSeconds: 1 },
      { status: "admitted", admittedUntil: "2026-12-27T10:10:00.000Z" },
    ];
    let statusIndex = 0;
    let route = "seats";
    const poll = createPollController({
      tick: () => {
        const next = statuses[statusIndex] ?? statuses[statuses.length - 1]!;
        statusIndex += 1;
        if (next.status === "admitted") route = "seats";
      },
      getIntervalMs: () => 1000,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id),
    });

    route = "waiting";
    poll.start();
    vi.advanceTimersByTime(1000);
    expect(route).toBe("waiting");
    vi.advanceTimersByTime(1000);
    expect(route).toBe("seats");

    const returnedAvailability = {
      showtimeId: "show-1",
      soldSeatIds: [],
      heldSeatIds: ["s3"],
      myHolds: heldDuringHandover,
      pollAfterMs: 3000,
      serverTime: "2026-12-27T10:00:02.000Z",
    };
    expect(selectedIdsFromMyHolds(returnedAvailability.myHolds)).toEqual(["s1", "s2"]);
    const states = buildSeatStateMap(returnedAvailability);
    expect(states.s1).toBe("heldByMe");
    expect(states.s2).toBe("heldByMe");
    expect(states.s3).toBe("held");
    expect(earliestExpiresAt(returnedAvailability.myHolds)).toBe("2026-12-27T10:09:30.000Z");
  });
});
