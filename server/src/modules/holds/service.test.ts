import { describe, expect, it, vi } from "vitest";

import { HttpError } from "../../lib/errors.js";
import { createHoldsService } from "./service.js";
import type { HoldResult, RefreshResult, ReleaseResult } from "./store.js";
import type { HoldsRepository } from "./types.js";

const SHOWTIME_ID = "11111111-1111-4111-8111-111111111111";
const SCREEN_ID = "22222222-2222-4222-8222-222222222222";
const SEAT_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_SEAT_ID = "44444444-4444-4444-8444-444444444444";
const USER_ID = "55555555-5555-4555-8555-555555555555";

function makeRepo(overrides: Partial<HoldsRepository> = {}): HoldsRepository {
  return {
    findShowtime: vi.fn(async () => ({
      id: SHOWTIME_ID,
      screenId: SCREEN_ID,
      status: "scheduled" as const,
      startsAt: new Date("2099-01-01T10:00:00Z"),
    })),
    findSeat: vi.fn(async () => ({ id: SEAT_ID, screenId: SCREEN_ID })),
    isSeatSold: vi.fn(async () => false),
    listSoldSeatIds: vi.fn(async () => []),
    getScreenLayoutForShowtime: vi.fn(async () => ({ seatIds: [SEAT_ID, OTHER_SEAT_ID] })),
    ...overrides,
  };
}

function makeStore() {
  return {
    hold: vi.fn(async (_showtimeId: string, _seatId: string, _userId: string): Promise<HoldResult> => ({ status: "OK", expiresAt: new Date("2099-01-01T10:10:00Z") })),
    release: vi.fn(async (_showtimeId: string, _seatId: string, _userId: string): Promise<ReleaseResult> => "RELEASED"),
    refresh: vi.fn(async (_showtimeId: string, _seatIds: readonly string[], _userId: string): Promise<RefreshResult> => "REFRESHED"),
    readHoldUserIds: vi.fn(async (_showtimeId: string, _seatIds: readonly string[]) => new Map<string, string>()),
    readHoldTtls: vi.fn(async (_showtimeId: string, _seatIds: readonly string[]) => new Map<string, number>()),
    deleteShowtimeHolds: vi.fn(async (_showtimeId: string) => 0),
    holdKey: vi.fn((showtimeId: string, seatId: string) => `hold:${showtimeId}:${seatId}`),
    userSetKey: vi.fn((userId: string, showtimeId: string) => `holds:user:${userId}:${showtimeId}`),
  };
}

describe("holds service", () => {
  it("holds a seat and returns 201", async () => {
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }) },
    });

    const result = await service.createHold({
      userId: USER_ID,
      showtimeId: SHOWTIME_ID,
      seatId: SEAT_ID,
    });

    expect(result.status).toBe(201);
    expect(result.body.seatId).toBe(SEAT_ID);
  });

  it("returns 200 for ALREADY_YOURS without resetting TTL (store decides)", async () => {
    const store = makeStore();
    store.hold.mockResolvedValueOnce({ status: "ALREADY_YOURS", expiresAt: new Date("2099-01-01T10:05:00Z") });
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
    });

    const result = await service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID });

    expect(result.status).toBe(200);
    expect(result.body.expiresAt).toBe("2099-01-01T10:05:00.000Z");
    expect(store.hold).toHaveBeenCalledTimes(1);
  });

  it("rejects when showtime not found", async () => {
    const service = createHoldsService({
      repository: makeRepo({ findShowtime: vi.fn(async () => undefined) }),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 404, code: "SHOWTIME_NOT_FOUND" });
  });

  it("rejects cancelled showtime", async () => {
    const service = createHoldsService({
      repository: makeRepo({
        findShowtime: vi.fn(async () => ({ id: SHOWTIME_ID, screenId: SCREEN_ID, status: "cancelled" as const, startsAt: new Date("2099-01-01T10:00:00Z") })),
      }),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 409, code: "SHOWTIME_CANCELLED" });
  });

  it("rejects started showtime", async () => {
    const service = createHoldsService({
      repository: makeRepo({
        findShowtime: vi.fn(async () => ({ id: SHOWTIME_ID, screenId: SCREEN_ID, status: "scheduled" as const, startsAt: new Date("2000-01-01T10:00:00Z") })),
      }),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }) },
      now: () => new Date("2026-01-01T00:00:00Z"),
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 409, code: "SHOWTIME_CLOSED" });
  });

  it("rejects seat from another screen", async () => {
    const service = createHoldsService({
      repository: makeRepo({ findSeat: vi.fn(async () => ({ id: SEAT_ID, screenId: "other-screen" })) }),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 404, code: "SEAT_NOT_FOUND" });
  });

  it("rejects NOT_ADMITTED", async () => {
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: false }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 403, code: "NOT_ADMITTED" });
  });

  it("rejects sold seat", async () => {
    const service = createHoldsService({
      repository: makeRepo({ isSeatSold: vi.fn(async () => true) }),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 409, code: "SEAT_SOLD" });
  });

  it("maps TAKEN to 409", async () => {
    const store = makeStore();
    store.hold.mockResolvedValueOnce({ status: "TAKEN" });
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 409, code: "SEAT_TAKEN" });
  });

  it("maps HOLD_LIMIT to 409", async () => {
    const store = makeStore();
    store.hold.mockResolvedValueOnce({ status: "HOLD_LIMIT" });
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 409, code: "HOLD_LIMIT" });
  });

  it("fails closed when store throws", async () => {
    const store = makeStore();
    store.hold.mockRejectedValueOnce(new Error("redis down"));
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 503, code: "HOLDS_UNAVAILABLE" });
  });

  it("release NOT_OWNER returns 404 HOLD_NOT_FOUND", async () => {
    const store = makeStore();
    store.release.mockResolvedValueOnce("NOT_OWNER");
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
    });

    await expect(service.releaseHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 404, code: "HOLD_NOT_FOUND" });
  });

  it("refreshes admission once after a successful hold", async () => {
    const refresh = vi.fn(async () => undefined);
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }), refresh },
    });

    const result = await service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID, requestId: "req-1" });

    expect(result.status).toBe(201);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(USER_ID, SHOWTIME_ID);
  });

  it("does not refresh admission when the hold fails", async () => {
    const refresh = vi.fn(async () => undefined);
    const store = makeStore();
    store.hold.mockResolvedValueOnce({ status: "TAKEN" });
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }), refresh },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 409, code: "SEAT_TAKEN" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not refresh admission when the hold fails with 403 NOT_ADMITTED", async () => {
    const refresh = vi.fn(async () => undefined);
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: false }), refresh },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 403, code: "NOT_ADMITTED" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not refresh admission when the hold fails with 503 HOLDS_UNAVAILABLE", async () => {
    const refresh = vi.fn(async () => undefined);
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: {
        check: async () => { throw new HttpError(503, "Service unavailable", "HOLDS_UNAVAILABLE"); },
        refresh,
      },
    });

    await expect(service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID }))
      .rejects.toMatchObject({ status: 503, code: "HOLDS_UNAVAILABLE" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps 201 when admission refresh throws", async () => {
    const refresh = vi.fn(async () => { throw new Error("redis down"); });
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }), refresh },
    });

    const result = await service.createHold({ userId: USER_ID, showtimeId: SHOWTIME_ID, seatId: SEAT_ID });

    expect(result.status).toBe(201);
    expect(result.body.seatId).toBe(SEAT_ID);
  });
});

describe("availability", () => {
  it("sold beats held: a sold seat that also has a hold is not reported as held", async () => {
    const store = makeStore();
    store.readHoldUserIds.mockResolvedValueOnce(new Map([[OTHER_SEAT_ID, "other-user"]]));
    const service = createHoldsService({
      repository: makeRepo({ listSoldSeatIds: vi.fn(async () => [OTHER_SEAT_ID]) }),
      store,
      admission: { check: async () => ({ admitted: true }) },
      now: () => new Date("2026-01-01T00:00:00Z"),
    });

    const result = await service.getAvailability({ showtimeId: SHOWTIME_ID, userId: USER_ID });
    expect(result.soldSeatIds).toEqual([OTHER_SEAT_ID]);
    expect(result.heldSeatIds).toEqual([]);
    expect(result.myHolds).toEqual([]);
  });

  it("myHolds only contains the caller's seats; another user's hold is reported as held", async () => {
    const store = makeStore();
    store.readHoldUserIds.mockResolvedValueOnce(
      new Map([
        [SEAT_ID, USER_ID],
        [OTHER_SEAT_ID, "other-user"],
      ]),
    );
    store.readHoldTtls.mockResolvedValueOnce(new Map([[SEAT_ID, 120000]]));
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
      now: () => new Date("2026-01-01T00:00:00Z"),
    });

    const result = await service.getAvailability({ showtimeId: SHOWTIME_ID, userId: USER_ID });
    expect(result.myHolds).toEqual([
      { seatId: SEAT_ID, expiresAt: "2026-01-01T00:02:00.000Z" },
    ]);
    expect(result.heldSeatIds).toEqual([OTHER_SEAT_ID]);
    expect(result.pollAfterMs).toBe(3000);
  });

  it("a guest gets an empty myHolds and sees every live hold as held", async () => {
    const store = makeStore();
    store.readHoldUserIds.mockResolvedValueOnce(
      new Map([
        [SEAT_ID, USER_ID],
        [OTHER_SEAT_ID, "other-user"],
      ]),
    );
    const service = createHoldsService({
      repository: makeRepo(),
      store,
      admission: { check: async () => ({ admitted: true }) },
      now: () => new Date("2026-01-01T00:00:00Z"),
    });

    const result = await service.getAvailability({ showtimeId: SHOWTIME_ID });
    expect(result.myHolds).toEqual([]);
    expect(result.heldSeatIds.sort()).toEqual([SEAT_ID, OTHER_SEAT_ID].sort());
    expect(store.readHoldTtls).not.toHaveBeenCalled();
  });

  it("refreshes admission on availability for a signed-in user and not for a guest", async () => {
    const refresh = vi.fn(async () => undefined);
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }), refresh },
      now: () => new Date("2026-01-01T00:00:00Z"),
    });

    await service.getAvailability({ showtimeId: SHOWTIME_ID, userId: USER_ID });
    await service.getAvailability({ showtimeId: SHOWTIME_ID });

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(USER_ID, SHOWTIME_ID);
  });

  it("keeps availability 200 when admission refresh throws", async () => {
    const refresh = vi.fn(async () => { throw new Error("redis down"); });
    const service = createHoldsService({
      repository: makeRepo(),
      store: makeStore(),
      admission: { check: async () => ({ admitted: true }), refresh },
      now: () => new Date("2026-01-01T00:00:00Z"),
    });

    const result = await service.getAvailability({ showtimeId: SHOWTIME_ID, userId: USER_ID });

    expect(result.showtimeId).toBe(SHOWTIME_ID);
    expect(result.serverTime).toBe("2026-01-01T00:00:00.000Z");
  });
});
