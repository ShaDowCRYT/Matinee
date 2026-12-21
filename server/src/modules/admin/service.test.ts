import { describe, expect, it } from "vitest";

import { createFakeRefundQueue, type RefundQueue } from "../../jobs/refundsQueueAdapter.js";
import { createFakePaymentProvider } from "../../providers/payments/fake.js";

import type { HoldStore } from "../holds/store.js";
import { createPaymentsRefundWorker } from "../payments/refundWorker.js";
import type { PaymentOrder, PaymentRepository } from "../payments/types.js";
import { createAdminService } from "./service.js";
import type {
  AdminRepository,
  FailedOrder,
  RefundableOrder,
  ShowtimeCancellationResult,
} from "./types.js";

const showtimeId = "33333333-3333-4333-8333-333333333333";
const firstOrderId = "11111111-1111-4111-8111-111111111111";
const secondOrderId = "22222222-2222-4222-8222-222222222222";
const adminUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function order(overrides: Partial<RefundableOrder> = {}): RefundableOrder {
  return {
    orderId: firstOrderId,
    userId: "44444444-4444-4444-8444-444444444444",
    providerTxId: "tx-1",
    amountCents: 2160,
    currency: "USD",
    ...overrides,
  };
}

function fakeHoldStore(): HoldStore & { releases: Array<{ showtimeId: string; seatId: string; userId: string }> } {
  const releases: Array<{ showtimeId: string; seatId: string; userId: string }> = [];
  return {
    releases,
    async hold() { throw new Error("not used"); },
    async release(showtimeIdValue: string, seatId: string, userId: string) {
      releases.push({ showtimeId: showtimeIdValue, seatId, userId });
      return "RELEASED";
    },
    async refresh() { return "NOT_OWNER"; },
    async readHoldUserIds() { return new Map(); },
    async readHoldTtls() { return new Map(); },
    async keys() { return []; },
    async deleteShowtimeHolds() { return 0; },
  } as unknown as HoldStore & { releases: Array<{ showtimeId: string; seatId: string; userId: string }> };
}

function fakeRepository(result: ShowtimeCancellationResult | undefined): AdminRepository & { calls: number } {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    async cancelShowtime(id) {
      calls += 1;
      return id === result?.showtimeId ? result : undefined;
    },
  };
}

function fakeCache() {
  const deleted: string[] = [];
  return {
    deleted,
    store: {
      async get() { return null; },
      async set() { return "OK"; },
      async del(...keys: string[]) { deleted.push(...keys); return keys.length; },
    },
  };
}

describe("admin showtime cancellation", () => {
  it("cancels a showtime and queues one refund job per paid order", async () => {
    const repository = fakeRepository({
      showtimeId,
      newlyCancelled: true,
      screenId: "screen-1",
      tmdbId: 100,
      cinemaId: "cinema-1",
      startsAt: new Date("2026-12-20T12:00:00Z"),
      refundableOrders: [
        order(),
        order({ orderId: secondOrderId, providerTxId: "tx-2", amountCents: 1200 }),
      ],
      failedOrders: [],
    });
    const queue = createFakeRefundQueue();
    const service = createAdminService({ repository, queue, holdStore: fakeHoldStore() });

    const response = await service.cancelShowtime({ showtimeId, adminUserId });

    expect(repository.calls).toBe(1);
    expect(response).toEqual({ showtimeId, status: "cancelled", refundCount: 2 });
    expect(queue.jobs).toEqual([
      {
        kind: "refund-order",
        orderId: firstOrderId,
        providerTxId: "tx-1",
        amountCents: 2160,
        currency: "USD",
        reason: "showtime_cancelled",
      },
      {
        kind: "refund-order",
        orderId: secondOrderId,
        providerTxId: "tx-2",
        amountCents: 1200,
        currency: "USD",
        reason: "showtime_cancelled",
      },
    ]);
  });

  it("returns 404 and queues nothing for an unknown showtime", async () => {
    const repository = fakeRepository(undefined);
    const queue = createFakeRefundQueue();
    const service = createAdminService({ repository, queue, holdStore: fakeHoldStore() });

    await expect(service.cancelShowtime({ showtimeId, adminUserId })).rejects.toMatchObject({
      status: 404,
      code: "SHOWTIME_NOT_FOUND",
    });
    expect(queue.jobs).toEqual([]);
  });

  it("requeues refunds for still-refund-pending orders with the same deterministic job id", async () => {
    const repository = fakeRepository({
      showtimeId,
      newlyCancelled: false,
      screenId: "screen-1",
      tmdbId: 100,
      cinemaId: "cinema-1",
      startsAt: new Date("2026-12-20T12:00:00Z"),
      refundableOrders: [order()],
      failedOrders: [],
    });
    const queue = createFakeRefundQueue();
    const service = createAdminService({ repository, queue, holdStore: fakeHoldStore() });

    const response = await service.cancelShowtime({ showtimeId, adminUserId, requestId: "request-1" });

    expect(response).toEqual({ showtimeId, status: "cancelled", refundCount: 1 });
    expect(queue.jobs).toHaveLength(1);
    expect(queue.jobIds).toEqual([`refund-${firstOrderId}`]);
    expect(queue.jobs[0]?.reason).toBe("showtime_cancelled");
  });

  it("fails pending orders and releases their holds on first cancel", async () => {
    const holdStore = fakeHoldStore();
    const cache = fakeCache();
    const failedOrders: FailedOrder[] = [
      { orderId: "order-pending-1", userId: "user-pending-1", seatIds: ["seat-a", "seat-b"] },
    ];
    const service = createAdminService({
      repository: fakeRepository({
        showtimeId,
        newlyCancelled: true,
        screenId: "screen-1",
        tmdbId: 100,
        cinemaId: "cinema-1",
        startsAt: new Date("2026-12-20T12:00:00Z"),
        refundableOrders: [],
        failedOrders,
      }),
      queue: createFakeRefundQueue(),
      holdStore,
      cacheStore: cache.store,
    });

    await service.cancelShowtime({ showtimeId, adminUserId });

    expect(holdStore.releases).toEqual([
      { showtimeId, seatId: "seat-a", userId: "user-pending-1" },
      { showtimeId, seatId: "seat-b", userId: "user-pending-1" },
    ]);
    expect(cache.deleted).toContain("seatmap:sold:" + showtimeId);
    expect(cache.deleted).toContain("catalogue:v1:showtimes:cinema:cinema-1:2026-12-20");
  });

  it("invalidates showtime list and sold-seat cache keys on first cancel only", async () => {
    const cache = fakeCache();
    const result = {
      showtimeId,
      newlyCancelled: true,
      screenId: "screen-1",
      tmdbId: 100,
      cinemaId: "cinema-1",
      startsAt: new Date("2026-12-20T12:00:00Z"),
      refundableOrders: [order()],
      failedOrders: [],
    };
    const firstRepo: AdminRepository = {
      async cancelShowtime() {
        return result;
      },
    };
    const secondRepo: AdminRepository = {
      async cancelShowtime() {
        return { ...result, newlyCancelled: false };
      },
    };
    const holdStore = fakeHoldStore();
    const queue = createFakeRefundQueue();
    const service = createAdminService({ repository: firstRepo, queue, holdStore, cacheStore: cache.store });

    await service.cancelShowtime({ showtimeId, adminUserId });
    const firstPassDeleted = [...cache.deleted];

    expect(firstPassDeleted).toContain(`seatmap:sold:${showtimeId}`);
    expect(firstPassDeleted).toContain("catalogue:v1:showtimes:cinema:cinema-1:2026-12-20");
    expect(firstPassDeleted).toContain("catalogue:v1:showtimes:movie:100:2026-12-20:7");

    await createAdminService({
      repository: secondRepo,
      queue,
      holdStore,
      cacheStore: cache.store,
    }).cancelShowtime({ showtimeId, adminUserId });
    expect(cache.deleted).toEqual(firstPassDeleted);
  });

  it("second cancel does not create new statuses or ledger rows and uses same refund job id", async () => {
    const refundable = [order()];
    const queue = createFakeRefundQueue();
    const holdStore = fakeHoldStore();
    let first = true;
    const repo: AdminRepository = {
      async cancelShowtime() {
        if (first) {
          first = false;
          return {
            showtimeId,
            newlyCancelled: true,
            screenId: "screen-1",
            tmdbId: 100,
            cinemaId: "cinema-1",
            startsAt: new Date("2026-12-20T12:00:00Z"),
            refundableOrders: refundable,
            failedOrders: [{ orderId: "pending-1", userId: "u1", seatIds: ["s1"] }],
          };
        }
        return {
          showtimeId,
          newlyCancelled: false,
          screenId: "screen-1",
          tmdbId: 100,
          cinemaId: "cinema-1",
          startsAt: new Date("2026-12-20T12:00:00Z"),
          refundableOrders: refundable,
          failedOrders: [],
        };
      },
    };

    const paymentOrders = new Map<string, PaymentOrder>([
      [firstOrderId, { id: firstOrderId, userId: "u1", showtimeId, status: "refund_pending", totalCents: 2160, currency: "USD", providerTxId: "tx-1" }],
    ]);
    let ledgerWrites = 0;
    const paymentRepository: PaymentRepository = {
      async insertEvent() { return "inserted"; },
      async findEvent() { return undefined; },
      async markEventProcessed() {},
      async findOrderById(id) { return paymentOrders.get(id); },
      async listOrderSeatIds() { return []; },
      async listBookedSeatIds() { return []; },
      async applyPaidOrder() { return { status: "duplicate", seatIds: [] }; },
      async markOrderFailed() { return undefined; },
      async markOrderRefundPending() { return { status: "duplicate", seatIds: [] }; },
      async markOrderRefunded(input) {
        const current = paymentOrders.get(input.orderId);
        if (!current || current.status !== "refund_pending") return { status: "duplicate", order: current };
        current.status = "refunded";
        ledgerWrites += 1;
        return { status: "refunded", order: current };
      },
    };

    const service = createAdminService({ repository: repo, queue, holdStore });
    await service.cancelShowtime({ showtimeId, adminUserId });
    await service.cancelShowtime({ showtimeId, adminUserId });

    const worker = createPaymentsRefundWorker({ provider: createFakePaymentProvider(), repository: paymentRepository });
    for (const job of queue.jobs) {
      await worker({ data: job } as never);
    }

    expect(queue.jobIds).toEqual([`refund-${firstOrderId}`, `refund-${firstOrderId}`]);
    expect(holdStore.releases).toHaveLength(1);
    expect(ledgerWrites).toBe(1);
    expect(paymentOrders.get(firstOrderId)?.status).toBe("refunded");
  });

  it("returns 503 when a refund job cannot be queued", async () => {
    const queue: RefundQueue = {
      async enqueueRefund() {
        throw new Error("redis down");
      },
      async close() {},
    };
    const service = createAdminService({
      repository: fakeRepository({
        showtimeId,
        newlyCancelled: true,
        screenId: "screen-1",
        tmdbId: 100,
        cinemaId: "cinema-1",
        startsAt: new Date("2026-12-20T12:00:00Z"),
        refundableOrders: [order()],
        failedOrders: [],
      }),
      queue,
      holdStore: fakeHoldStore(),
    });

    await expect(service.cancelShowtime({ showtimeId, adminUserId })).rejects.toMatchObject({
      status: 503,
      code: "REFUND_QUEUE_UNAVAILABLE",
    });
  });
});
