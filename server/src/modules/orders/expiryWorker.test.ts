import { describe, expect, it, vi } from "vitest";

import { logger } from "../../lib/logger.js";
import type { HoldStore } from "../holds/store.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import { createOrdersExpiryWorker } from "./expiryWorker.js";
import type { ExpirableOrder, OrderRecord, OrdersRepository } from "./types.js";

const NOW = new Date("2026-12-20T10:00:00.000Z");
const PAST = new Date("2026-12-20T09:59:50.000Z");
const FUTURE = new Date("2026-12-20T10:00:10.000Z");

function order(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: "o1",
    userId: "u1",
    showtimeId: "s1",
    status: "pending_payment",
    subtotalCents: 1000,
    serviceFeeCents: 80,
    totalCents: 1080,
    currency: "USD",
    providerTxId: null,
    holdExpiresAt: PAST,
    createdAt: PAST,
    updatedAt: PAST,
    seatIds: ["seat-a", "seat-b"],
    seats: [],
    ...overrides,
  };
}

function makeHoldStore() {
  const calls: Array<{ seatId: string; userId: string }> = [];
  const store = {
    release: vi.fn(async (_showtimeId: string, seatId: string, userId: string) => {
      calls.push({ seatId, userId });
      return "RELEASED" as const;
    }),
  } as unknown as HoldStore;
  return { store, calls };
}

function makeRepo(current: OrderRecord | undefined, expired: ExpirableOrder[] = []) {
  return {
    markOrderExpired: vi.fn(async (orderId: string) => {
      if (!current || current.id !== orderId || current.status !== "pending_payment") return undefined;
      if (current.holdExpiresAt.getTime() >= NOW.getTime()) return undefined;
      current.status = "expired";
      return { ...current };
    }),
    findOrderById: vi.fn(async (orderId: string) => (current?.id === orderId ? { ...current } : undefined)),
    listExpiredPendingOrders: vi.fn(async () => expired),
  } as unknown as OrdersRepository;
}

function job(data: { kind: "expire-order"; orderId: string } | { kind: "expiry-sweep" }) {
  return { data, id: "job-1", attemptsMade: 0 } as never;
}

describe("orders expiry worker", () => {
  it("expires a pending order past hold time and releases holds", async () => {
    const current = order();
    const repo = makeRepo(current);
    const { store, calls } = makeHoldStore();
    const worker = createOrdersExpiryWorker({ repository: repo, holdStore: store, now: () => NOW });

    await worker(job({ kind: "expire-order", orderId: "o1" }));

    expect(repo.markOrderExpired).toHaveBeenCalledWith("o1", NOW);
    expect(current.status).toBe("expired");
    expect(calls).toEqual([
      { seatId: "seat-a", userId: "u1" },
      { seatId: "seat-b", userId: "u1" },
    ]);
  });

  it("does nothing to a paid order", async () => {
    const current = order({ status: "paid" });
    const repo = makeRepo(current);
    const { store, calls } = makeHoldStore();
    const worker = createOrdersExpiryWorker({ repository: repo, holdStore: store, now: () => NOW });

    await worker(job({ kind: "expire-order", orderId: "o1" }));

    expect(repo.markOrderExpired).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
    expect(current.status).toBe("paid");
  });

  it("sweep catches an expired pending order whose delayed job was lost", async () => {
    const current = order();
    const expired: ExpirableOrder[] = [
      { id: "o1", userId: "u1", showtimeId: "s1", status: "pending_payment", holdExpiresAt: PAST, seatIds: ["seat-a"] },
    ];
    const repo = makeRepo(current, expired);
    const { store, calls } = makeHoldStore();
    const worker = createOrdersExpiryWorker({ repository: repo, holdStore: store, now: () => NOW });

    await worker(job({ kind: "expiry-sweep" }));

    expect(repo.listExpiredPendingOrders).toHaveBeenCalledWith(NOW, 100);
    expect(current.status).toBe("expired");
    expect(calls.map((c) => c.seatId)).toEqual(["seat-a"]);
  });

  it("running twice is harmless (second run is a no-op)", async () => {
    const current = order();
    const repo = makeRepo(current);
    const { store, calls } = makeHoldStore();
    const worker = createOrdersExpiryWorker({ repository: repo, holdStore: store, now: () => NOW });

    await worker(job({ kind: "expire-order", orderId: "o1" }));
    await worker(job({ kind: "expire-order", orderId: "o1" }));

    expect(current.status).toBe("expired");
    expect(calls).toHaveLength(2); // released once (2 seats) on first run only
  });

  it("writes exactly one ORDER_EXPIRED row for the state change", async () => {
    const current = order();
    const repo = makeRepo(current);
    const { store } = makeHoldStore();
    const logs = createTestPaymentLogs({ now: () => NOW });
    const worker = createOrdersExpiryWorker({
      repository: repo,
      holdStore: store,
      paymentLogs: logs.service,
      now: () => NOW,
    });

    await worker(job({ kind: "expire-order", orderId: "o1" }));

    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: "o1",
      txRef: "o1",
      event: "ORDER_EXPIRED",
      fromStatus: "pending_payment",
      toStatus: "expired",
      amountCents: 1080,
      currency: "USD",
      reasonCode: "hold_expired",
      actorType: "system",
      requestId: "job-1",
      dedupeKey: "order-expired:o1",
      metadata: { jobId: "job-1", seatCount: 2 },
    });

    await worker(job({ kind: "expire-order", orderId: "o1" }));
    expect(logs.repository.rows).toHaveLength(1);
  });

  it("keeps expiring the order when the best-effort log write fails", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const current = order();
    const repo = makeRepo(current);
    const { store, calls } = makeHoldStore();
    const logs = createTestPaymentLogs({ now: () => NOW });
    logs.repository.failError = new Error("log store down");
    const worker = createOrdersExpiryWorker({
      repository: repo,
      holdStore: store,
      paymentLogs: logs.service,
      now: () => NOW,
    });

    await worker(job({ kind: "expire-order", orderId: "o1" }));

    expect(current.status).toBe("expired");
    expect(calls).toHaveLength(2);
    expect(errorSpy).toHaveBeenCalledWith("payment log write failed", {
      event: "ORDER_EXPIRED",
      orderId: "o1",
      error: "log store down",
    });
    errorSpy.mockRestore();
  });

  it("does not expire an order whose hold has not expired yet", async () => {
    const current = order({ holdExpiresAt: FUTURE });
    const repo = makeRepo(current);
    const { store } = makeHoldStore();
    const worker = createOrdersExpiryWorker({ repository: repo, holdStore: store, now: () => NOW });

    await worker(job({ kind: "expire-order", orderId: "o1" }));

    expect(repo.markOrderExpired).not.toHaveBeenCalled();
    expect(current.status).toBe("pending_payment");
  });
});
