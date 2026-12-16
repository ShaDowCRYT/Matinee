// Copied from rota: server/src/modules/billing/worker.test.ts (9eb0544). Changes: Matinee orders/seats/ledger, owner-checked hold release, cache invalidation, exact cents, no Rota shards or teams.
import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { CacheStore } from "../../lib/cache.js";
import { isUniqueViolation } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { HoldStore } from "../holds/store.js";
import type {
  PaymentProvider,
  VerifiedTransaction,
} from "../../providers/payments/types.js";
import { createPaymentsWebhookWorker } from "./worker.js";
import type {
  PaymentApplyOutcome,
  PaymentOrder,
  PaymentRepository,
  WebhookEventRow,
} from "./types.js";

const now = new Date("2026-01-01T00:00:00.000Z");

interface BookingRow {
  orderId: string;
  showtimeId: string;
  seatId: string;
  userId: string;
}

interface LedgerRow {
  orderId: string;
  type: "charge" | "refund";
  amountCents: number;
  currency: string;
  providerRef: string | null;
  idempotencyRef: string | null;
}

class FakePaymentRepository implements PaymentRepository {
  readonly events = new Map<string, WebhookEventRow>();
  readonly orders = new Map<string, PaymentOrder>();
  readonly seatIds = new Map<string, string[]>();
  readonly bookings: BookingRow[] = [];
  readonly ledger: LedgerRow[] = [];
  conflict = false;

  constructor(
    event: WebhookEventRow,
    order: PaymentOrder,
    seatIds: string[],
  ) {
    this.events.set(event.eventId, event);
    this.orders.set(order.id, order);
    this.seatIds.set(order.id, seatIds);
  }

  addEvent(event: WebhookEventRow): void {
    this.events.set(event.eventId, event);
  }

  async insertEvent(): Promise<"inserted" | "duplicate"> {
    return "inserted";
  }

  async findEvent(eventId: string): Promise<WebhookEventRow | undefined> {
    return this.events.get(eventId);
  }

  async markEventProcessed(eventId: string): Promise<void> {
    const event = this.events.get(eventId);
    if (event !== undefined) event.processedAt = now;
  }

  async findOrderById(orderId: string): Promise<PaymentOrder | undefined> {
    return this.orders.get(orderId);
  }

  async listOrderSeatIds(orderId: string): Promise<string[]> {
    return this.seatIds.get(orderId) ?? [];
  }

  async applyPaidOrder(input: {
    orderId: string;
    providerTxId: string;
  }): Promise<PaymentApplyOutcome> {
    const order = this.orders.get(input.orderId);
    const seatIds = await this.listOrderSeatIds(input.orderId);
    if (order === undefined || this.conflict) {
      return { status: "conflict", seatIds };
    }
    if (order.status !== "pending_payment") {
      return { status: "duplicate", order, seatIds };
    }

    order.status = "paid";
    order.providerTxId = input.providerTxId;
    for (const seatId of seatIds) {
      this.bookings.push({
        orderId: order.id,
        showtimeId: order.showtimeId,
        seatId,
        userId: order.userId,
      });
    }
    this.ledger.push({
      orderId: order.id,
      type: "charge",
      amountCents: order.totalCents,
      currency: order.currency,
      providerRef: input.providerTxId,
      idempotencyRef: `${order.id}:charge`,
    });
    return { status: "applied", order, seatIds };
  }

  async markOrderFailed(orderId: string): Promise<PaymentOrder | undefined> {
    const order = this.orders.get(orderId);
    if (order === undefined || order.status !== "pending_payment") {
      return undefined;
    }
    order.status = "failed";
    return order;
  }
}

function makeOrder(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return {
    id: randomUUID(),
    userId: randomUUID(),
    showtimeId: randomUUID(),
    status: "pending_payment",
    totalCents: 2160,
    currency: "USD",
    providerTxId: null,
    ...overrides,
  };
}

function makeEvent(
  eventId: string,
  orderId: string,
  providerTxId: string,
): WebhookEventRow {
  return {
    eventId,
    provider: "flutterwave",
    payload: { event: "charge.completed", data: { id: providerTxId, tx_ref: orderId } },
    receivedAt: now,
    processedAt: null,
  };
}

interface ProviderOptions {
  verified?: Partial<VerifiedTransaction>;
  failuresBeforeSuccess?: number;
}

function providerFor(
  orderId: string,
  providerTxId: string,
  options: ProviderOptions = {},
): PaymentProvider & { verifyCalls: string[] } {
  const verified: VerifiedTransaction = {
    providerTxId,
    txRef: orderId,
    status: "successful",
    amountCents: 2160,
    currency: "USD",
    ...options.verified,
  };
  let failuresLeft = options.failuresBeforeSuccess ?? 0;
  const verifyCalls: string[] = [];
  return {
    verifyCalls,
    verifyWebhookAuth() {
      return false;
    },
    async createCheckout() {
      throw new Error("unused");
    },
    async verifyTransaction(providerTxIdToVerify) {
      verifyCalls.push(providerTxIdToVerify);
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error("provider temporary");
      }
      return verified;
    },
    async verifyByReference() {
      return verified;
    },
    parseWebhook() {
      return undefined;
    },
    describeIgnoredWebhook() {
      return { topLevelKeys: [], dataKeys: [] };
    },
  };
}

function harness(
  repository: FakePaymentRepository,
  provider: PaymentProvider,
) {
  const releaseCalls: string[] = [];
  const deletedKeys: string[] = [];
  const holdStore = {
    async release(_showtimeId: string, seatId: string, userId: string) {
      releaseCalls.push(`${seatId}:${userId}`);
      return "RELEASED" as const;
    },
  } as unknown as HoldStore;
  const cacheStore: CacheStore = {
    async get() {
      return null;
    },
    async set() {},
    async del(...keys) {
      deletedKeys.push(...keys);
      return keys.length;
    },
  };
  const worker = createPaymentsWebhookWorker({
    provider,
    repository,
    holdStore,
    cacheStore,
  });
  return { worker, releaseCalls, deletedKeys };
}

function job(eventId: string, orderId: string): never {
  return {
    data: {
      eventKey: eventId,
      orderId,
      txRef: orderId,
    },
  } as never;
}

describe("payment webhook worker", () => {
  it("books seats, writes one charge ledger row, releases holds, and invalidates cache", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const seatIds = [randomUUID(), randomUUID()];
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      seatIds,
    );
    const { worker, releaseCalls, deletedKeys } = harness(
      repository,
      providerFor(order.id, providerTxId),
    );

    await worker(job(eventId, order.id));

    expect(order.status).toBe("paid");
    expect(order.providerTxId).toBe(providerTxId);
    expect(repository.bookings).toHaveLength(2);
    expect(repository.ledger).toEqual([
      {
        orderId: order.id,
        type: "charge",
        amountCents: 2160,
        currency: "USD",
        providerRef: providerTxId,
        idempotencyRef: `${order.id}:charge`,
      },
    ]);
    expect(repository.events.get(eventId)?.processedAt).toEqual(now);
    expect(releaseCalls).toEqual(seatIds.map((seatId) => `${seatId}:${order.userId}`));
    expect(deletedKeys).toEqual([`seatmap:sold:${order.showtimeId}`]);
  });

  it("processes two events for the same order only once", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const firstEventId = `charge.completed:${providerTxId}:successful:first`;
    const secondEventId = `charge.completed:${providerTxId}:successful:second`;
    const seatIds = [randomUUID()];
    const repository = new FakePaymentRepository(
      makeEvent(firstEventId, order.id, providerTxId),
      order,
      seatIds,
    );
    repository.addEvent(makeEvent(secondEventId, order.id, providerTxId));
    const { worker } = harness(repository, providerFor(order.id, providerTxId));

    await worker(job(firstEventId, order.id));
    await worker(job(secondEventId, order.id));

    expect(repository.bookings).toHaveLength(1);
    expect(repository.ledger).toHaveLength(1);
    expect(order.status).toBe("paid");
  });

  it("retries a provider failure without writing ledger rows", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      [randomUUID()],
    );
    const { worker } = harness(
      repository,
      providerFor(order.id, providerTxId, { failuresBeforeSuccess: 1 }),
    );

    await expect(worker(job(eventId, order.id))).rejects.toThrow("provider temporary");
    expect(repository.ledger).toHaveLength(0);
    expect(repository.events.get(eventId)?.processedAt).toBeNull();

    await worker(job(eventId, order.id));
    expect(repository.ledger).toHaveLength(1);
    expect(order.status).toBe("paid");
  });

  it("fails the order and releases holds on an amount mismatch", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const seatIds = [randomUUID()];
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      seatIds,
    );
    const { worker, releaseCalls } = harness(
      repository,
      providerFor(order.id, providerTxId, {
        verified: { amountCents: 999 },
      }),
    );

    await worker(job(eventId, order.id));

    expect(order.status).toBe("failed");
    expect(repository.bookings).toHaveLength(0);
    expect(repository.ledger).toHaveLength(0);
    expect(releaseCalls).toEqual([`${seatIds[0]}:${order.userId}`]);
    expect(repository.events.get(eventId)?.processedAt).toEqual(now);
  });

  it("fails the order on a currency mismatch", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      [randomUUID()],
    );
    const { worker } = harness(
      repository,
      providerFor(order.id, providerTxId, {
        verified: { currency: "EUR" },
      }),
    );

    await worker(job(eventId, order.id));

    expect(order.status).toBe("failed");
    expect(repository.ledger).toHaveLength(0);
  });

  it("fails the order on a tx_ref mismatch", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      [randomUUID()],
    );
    const { worker } = harness(
      repository,
      providerFor(order.id, providerTxId, {
        verified: { txRef: randomUUID() },
      }),
    );

    await worker(job(eventId, order.id));

    expect(order.status).toBe("failed");
    expect(repository.bookings).toHaveLength(0);
  });

  it("fails the order when the provider status is not successful", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      [randomUUID()],
    );
    const { worker } = harness(
      repository,
      providerFor(order.id, providerTxId, {
        verified: { status: "failed" },
      }),
    );

    await worker(job(eventId, order.id));

    expect(order.status).toBe("failed");
    expect(repository.ledger).toHaveLength(0);
  });

  it("leaves the order pending when the booking constraint rejects a seat", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      [randomUUID()],
    );
    repository.applyPaidOrder = async (input) => {
      void input;
      const error = Object.assign(new Error("duplicate key value violates unique constraint"), {
        cause: {
          code: "23505",
          constraint: "bookings_showtime_seat_unique",
          table: "bookings",
          column: undefined,
        },
      });
      expect(isUniqueViolation(error)).toBe(true);
      return { status: "conflict", seatIds: [randomUUID()] };
    };
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const { worker } = harness(repository, providerFor(order.id, providerTxId));

    await worker(job(eventId, order.id));

    expect(order.status).toBe("pending_payment");
    expect(repository.bookings).toHaveLength(0);
    expect(repository.ledger).toHaveLength(0);
    expect(repository.events.get(eventId)?.processedAt).toEqual(now);
    expect(warn).toHaveBeenCalledWith(
      "payment webhook conflict",
      expect.objectContaining({ reason: "LATE_OR_CONFLICT", orderId: order.id }),
    );
  });

  it("marks an event with no order as processed", async () => {
    const order = makeOrder();
    const providerTxId = "123456";
    const eventId = `charge.completed:${providerTxId}:successful`;
    const repository = new FakePaymentRepository(
      makeEvent(eventId, order.id, providerTxId),
      order,
      [],
    );
    repository.orders.delete(order.id);
    const { worker } = harness(repository, providerFor(order.id, providerTxId));

    await worker(job(eventId, order.id));

    expect(repository.events.get(eventId)?.processedAt).toEqual(now);
    expect(repository.ledger).toHaveLength(0);
  });
});
