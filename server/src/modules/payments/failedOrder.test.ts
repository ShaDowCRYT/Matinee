import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { createFakeRefundQueue } from "../../jobs/refundsQueueAdapter.js";
import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { HoldStore } from "../holds/store.js";
import type { PaymentProvider, VerifiedTransaction } from "../../providers/payments/types.js";
import type { PaymentOrder, PaymentRepository, WebhookEventRow } from "./types.js";
import { createPaymentsWebhookWorker } from "./worker.js";

const FIXED_NOW = new Date("2026-12-31T08:00:00.000Z");

class FakeFailedOrderRepository implements PaymentRepository {
  readonly events = new Map<string, WebhookEventRow>();
  readonly orders = new Map<string, PaymentOrder>();
  readonly seatIds = new Map<string, string[]>();
  readonly bookings: Array<{ orderId: string; seatId: string }> = [];
  readonly ledger: Array<{
    orderId: string;
    type: "charge" | "refund";
    amountCents: number;
    currency: string;
    providerRef: string | null;
    idempotencyRef: string | null;
  }> = [];

  constructor(event: WebhookEventRow, order: PaymentOrder, seatIds: string[]) {
    this.events.set(event.eventId, event);
    this.orders.set(order.id, order);
    this.seatIds.set(order.id, seatIds);
  }

  addEvent(event: WebhookEventRow): void {
    this.events.set(event.eventId, event);
  }

  async insertEvent() {
    return "inserted" as const;
  }

  async findEvent(eventId: string) {
    return this.events.get(eventId);
  }

  async markEventProcessed(eventId: string) {
    const ev = this.events.get(eventId);
    if (ev) ev.processedAt = FIXED_NOW;
  }

  async findOrderById(orderId: string) {
    return this.orders.get(orderId);
  }

  async listOrderSeatIds(orderId: string) {
    return this.seatIds.get(orderId) ?? [];
  }

  async listBookedSeatIds() {
    return [];
  }

  async applyPaidOrder(input: { orderId: string; providerTxId: string }) {
    const order = this.orders.get(input.orderId);
    const seatIds = await this.listOrderSeatIds(input.orderId);
    return { status: "duplicate" as const, order, seatIds };
  }

  async markOrderFailed(orderId: string) {
    return this.orders.get(orderId);
  }

  async markOrderRefundPending(input: { orderId: string; providerTxId: string }) {
    const order = this.orders.get(input.orderId);
    const seatIds = await this.listOrderSeatIds(input.orderId);
    if (!order || (order.status !== "pending_payment" && order.status !== "expired" && order.status !== "failed")) {
      return { status: "duplicate" as const, order, seatIds };
    }
    order.status = "refund_pending";
    order.providerTxId = input.providerTxId;
    const key = `${order.id}:charge`;
    if (!this.ledger.some((row) => row.idempotencyRef === key)) {
      this.ledger.push({
        orderId: order.id,
        type: "charge",
        amountCents: order.totalCents,
        currency: order.currency,
        providerRef: input.providerTxId,
        idempotencyRef: key,
      });
    }
    return { status: "late_refunded" as const, order, seatIds };
  }

  async markOrderRefunded() {
    return { status: "duplicate" as const };
  }
}

const fakeHoldStore = {
  release: async () => "NOT_OWNER",
  readHoldUserIds: async () => new Map(),
} as unknown as HoldStore;

function makeOrder(status: PaymentOrder["status"] = "failed"): PaymentOrder {
  return {
    id: randomUUID(),
    userId: randomUUID(),
    showtimeId: randomUUID(),
    status,
    totalCents: 1350,
    currency: "USD",
    providerTxId: null,
  };
}

function makeEvent(eventId: string, orderId: string, providerTxId: string): WebhookEventRow {
  return {
    eventId,
    provider: "flutterwave",
    payload: { event: "charge.completed", data: { id: providerTxId, tx_ref: orderId } },
    receivedAt: FIXED_NOW,
    processedAt: null,
  };
}

function makeProvider(verify: () => Promise<VerifiedTransaction>): PaymentProvider {
  return {
    createCheckout: async () => ({ checkoutUrl: "https://example.test/pay" }),
    verifyTransaction: verify,
    verifyByReference: verify,
    refundTransaction: async () => ({ providerRef: "r1", status: "success" }),
    verifyWebhookAuth: () => true,
    parseWebhook: () => undefined,
    describeIgnoredWebhook: () => ({ topLevelKeys: [], dataKeys: [] }),
  };
}

function runWorker(repo: PaymentRepository, provider: PaymentProvider) {
  const queue = createFakeRefundQueue();
  const worker = createPaymentsWebhookWorker({
    provider,
    repository: repo,
    holdStore: fakeHoldStore,
    cacheStore: { get: async () => null, set: async () => undefined, del: async () => 0 },
    queue,
  });
  return {
    queue,
    process: (eventKey: string, orderId: string) =>
      worker({ data: { eventKey, orderId, txRef: orderId } } as never),
  };
}

describe("late payment on failed order", () => {
  it("moves failed order to refund_pending with one charge row, one refund job, and no bookings", async () => {
    const order = makeOrder("failed");
    const event = makeEvent("ev-1", order.id, "9001");
    const repo = new FakeFailedOrderRepository(event, order, [randomUUID()]);
    const provider = makeProvider(async () => ({
      providerTxId: "9001",
      txRef: order.id,
      status: "successful",
      amountCents: 1350,
      currency: "USD",
    }));
    const warnSpy = vi.spyOn(logger, "warn");
    const { queue, process } = runWorker(repo, provider);

    await process("ev-1", order.id);

    expect(order.status).toBe("refund_pending");
    expect(repo.bookings).toEqual([]);
    expect(repo.ledger).toHaveLength(1);
    expect(repo.ledger[0]).toMatchObject({
      type: "charge",
      amountCents: 1350,
      idempotencyRef: `${order.id}:charge`,
      providerRef: "9001",
    });
    expect(queue.jobIds).toEqual([`refund-${order.id}`]);
    expect(warnSpy).toHaveBeenCalledWith("LATE_PAYMENT_ON_FAILED_ORDER", {
      orderId: order.id,
      from: "failed",
      to: "refund_pending",
    });
    warnSpy.mockRestore();

    // Same event again -> nothing new
    await process("ev-1", order.id);
    expect(repo.ledger).toHaveLength(1);
    expect(queue.jobs).toHaveLength(1);

    // Two different events for the same order -> still one charge row
    repo.addEvent(makeEvent("ev-2", order.id, "9001"));
    await process("ev-2", order.id);
    expect(repo.ledger).toHaveLength(1);
  });

  it("leaves failed order unchanged and logs PAYMENT_NEEDS_REVIEW on amount mismatch", async () => {
    const order = makeOrder("failed");
    const event = makeEvent("ev-mismatch", order.id, "9002");
    const repo = new FakeFailedOrderRepository(event, order, [randomUUID()]);
    const provider = makeProvider(async () => ({
      providerTxId: "9002",
      txRef: order.id,
      status: "successful",
      amountCents: 999,
      currency: "USD",
    }));
    const errorSpy = vi.spyOn(logger, "error");
    const { queue, process } = runWorker(repo, provider);

    await process("ev-mismatch", order.id);

    expect(order.status).toBe("failed");
    expect(repo.ledger).toEqual([]);
    expect(repo.bookings).toEqual([]);
    expect(queue.jobs).toEqual([]);
    expect(repo.events.get("ev-mismatch")?.processedAt).toEqual(FIXED_NOW);
    expect(errorSpy).toHaveBeenCalledWith("PAYMENT_NEEDS_REVIEW", {
      orderId: order.id,
      expectedAmountCents: 1350,
      paidAmountCents: 999,
    });
    errorSpy.mockRestore();
  });

  it("ignores failed order when verified payment status is not successful", async () => {
    const order = makeOrder("failed");
    const event = makeEvent("ev-fail-status", order.id, "9003");
    const repo = new FakeFailedOrderRepository(event, order, [randomUUID()]);
    const provider = makeProvider(async () => ({
      providerTxId: "9003",
      txRef: order.id,
      status: "failed",
      amountCents: 1350,
      currency: "USD",
    }));
    const { queue, process } = runWorker(repo, provider);

    await process("ev-fail-status", order.id);

    expect(order.status).toBe("failed");
    expect(repo.ledger).toEqual([]);
    expect(queue.jobs).toEqual([]);
    expect(repo.events.get("ev-fail-status")?.processedAt).toEqual(FIXED_NOW);
  });

  it("ignores failed order when transaction is not found (404)", async () => {
    const order = makeOrder("failed");
    const event = makeEvent("ev-404", order.id, "9004");
    const repo = new FakeFailedOrderRepository(event, order, [randomUUID()]);
    const provider = makeProvider(async () => {
      throw new HttpError(404, "Transaction not found", "NOT_FOUND");
    });
    const { queue, process } = runWorker(repo, provider);

    await process("ev-404", order.id);

    expect(order.status).toBe("failed");
    expect(repo.ledger).toEqual([]);
    expect(queue.jobs).toEqual([]);
    expect(repo.events.get("ev-404")?.processedAt).toEqual(FIXED_NOW);
  });
});
