import { describe, expect, it, vi } from "vitest";

import { createWaitingRoomService } from "./service.js";
import type { WaitingRoomStore } from "./store.js";
import type { WaitingRoomRepository } from "./types.js";

const SHOWTIME_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "55555555-5555-4555-8555-555555555555";

function repository(overrides: Partial<WaitingRoomRepository> = {}): WaitingRoomRepository {
  return {
    async findShowtime() {
      return {
        id: SHOWTIME_ID,
        status: "scheduled" as const,
        startsAt: new Date("2099-01-01T10:00:00Z"),
      };
    },
    ...overrides,
  };
}

function store(overrides: Partial<WaitingRoomStore> = {}): WaitingRoomStore {
  return {
    pollAfterSeconds: 3,
    async enter() { return { status: "admitted", admittedUntilMs: 1_700_000_000_000 }; },
    async status() { return { status: "not_in_queue" }; },
    async leave() {},
    async refreshAdmission() {},
    async isAdmitted() { return false; },
    ...overrides,
  } as unknown as WaitingRoomStore;
}

describe("waiting room service", () => {
  it("returns an admitted view with an ISO expiry", async () => {
    const service = createWaitingRoomService({
      repository: repository(),
      store: store(),
      admitPerSecond: 1,
    });

    const result = await service.enter({ userId: USER_ID, showtimeId: SHOWTIME_ID });

    expect(result).toEqual({
      status: "admitted",
      admittedUntil: new Date(1_700_000_000_000).toISOString(),
    });
  });

  it("returns position, estimated wait and poll interval for a queued user", async () => {
    const service = createWaitingRoomService({
      repository: repository(),
      store: store({
        status: async () => ({ status: "queued", position: 5 }),
      }),
      admitPerSecond: 2,
    });

    const result = await service.status({ userId: USER_ID, showtimeId: SHOWTIME_ID });

    expect(result).toEqual({
      status: "queued",
      position: 5,
      estimatedWaitSeconds: 3,
      pollAfterSeconds: 3,
    });
  });

  it("returns not_in_queue for a user who never entered", async () => {
    const service = createWaitingRoomService({
      repository: repository(),
      store: store(),
      admitPerSecond: 1,
    });

    await expect(service.status({ userId: USER_ID, showtimeId: SHOWTIME_ID }))
      .resolves.toEqual({ status: "not_in_queue" });
  });

  it("rejects unknown, cancelled and started showtimes", async () => {
    const cases = [
      { repo: repository({ findShowtime: async () => undefined }), code: "SHOWTIME_NOT_FOUND", status: 404 },
      {
        repo: repository({
          findShowtime: async () => ({ id: SHOWTIME_ID, status: "cancelled" as const, startsAt: new Date("2099-01-01T10:00:00Z") }),
        }),
        code: "SHOWTIME_CANCELLED",
        status: 409,
      },
      {
        repo: repository({
          findShowtime: async () => ({ id: SHOWTIME_ID, status: "scheduled" as const, startsAt: new Date("2020-01-01T10:00:00Z") }),
        }),
        code: "SHOWTIME_CLOSED",
        status: 409,
      },
    ];

    for (const item of cases) {
      const service = createWaitingRoomService({ repository: item.repo, store: store(), admitPerSecond: 1 });
      await expect(service.enter({ userId: USER_ID, showtimeId: SHOWTIME_ID }))
        .rejects.toMatchObject({ status: item.status, code: item.code });
    }
  });

  it("fails closed with WAITING_ROOM_UNAVAILABLE when Redis is down", async () => {
    const downStore = store({
      enter: vi.fn(async () => { throw new Error("redis down"); }),
      status: vi.fn(async () => { throw new Error("redis down"); }),
      leave: vi.fn(async () => { throw new Error("redis down"); }),
    });
    const service = createWaitingRoomService({
      repository: repository(),
      store: downStore,
      admitPerSecond: 1,
    });
    const input = { userId: USER_ID, showtimeId: SHOWTIME_ID };

    await expect(service.enter(input)).rejects.toMatchObject({ status: 503, code: "WAITING_ROOM_UNAVAILABLE" });
    await expect(service.status(input)).rejects.toMatchObject({ status: 503, code: "WAITING_ROOM_UNAVAILABLE" });
    await expect(service.leave(input)).rejects.toMatchObject({ status: 503, code: "WAITING_ROOM_UNAVAILABLE" });
  });
});
