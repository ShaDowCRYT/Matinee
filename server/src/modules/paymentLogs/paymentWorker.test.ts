import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { createFakeRefundQueue } from "../../jobs/refundsQueueAdapter.js";
import type { CacheStore } from "../../lib/cache.js";
import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { HoldStore } from "../holds/store.js";
import type { PaymentProvider, VerifiedTransaction } from "../../providers/payments/types.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import type {
  PaymentApplyOutcome,
  PaymentOrder,
  PaymentRepository,
  WebhookEventRow,
} from "../payments/types.js";
import { createPaymentsWebhookWorker } from "../payments/worker.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const EVENT_ID = "charge.completed:9001:successful";
const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const SHOWTIME_ID = "33333333-3333-4333-8333-333333333333";

class FakeRepository implements PaymentRepository {
  readonly events = new Map<string, WebhookEventRow>();
  readonly orders = new Map<string, PaymentOrder>();
  readonly seatIds = new Map<string, string[]>();
  readonly refundPendingInputs: Array<{
    orderId: string;
    providerTxId: string;
    fromStatus?: string;
    requestId?: string;
    reasonCode?: string;
  }> = [];

  constructor(order: PaymentOrder, eventId = EVENT_ID) {
    this.orders.set(order.id, order);
    this.seatIds.set(order.id, [randomUUID()]);
    this.events.set(eventId, {
      eventId,
      provider: "flutterwave",
      payload: { event: "charge.completed", data: { id: "9001", tx_ref: order.id } },
      receivedAt: NOW,
      processedAt: null,
    });
  }

  async insertEvent() {
    return "inserted" as const;
  }

  async findEvent(eventId: string) {
    return this.events.get(eventId);
  }

  async markEventProcessed(eventId: string) {
    const event = this.events.get(eventId);
    if (event !== undefined) event.processedAt = NOW;
  }

  async findOrderById(orderId: string) {
    return this.orders.get(orderId);
  }

  async listOrderSeatIds(orderId: string) {
    return this.seatIds.get(orderId) ?? [];
  }

  async listBookedSeatIds(): Promise<string[]> {
    return [];
  }

  async applyPaidOrder(input: {
    orderId: string;
    providerTxId: string;
    allowedStatus?: "pending_payment" | "expired";
    requestId?: string;
  }): Promise<PaymentApplyOutcome> {
    void input.requestId;
    const order = this.orders.get(input.orderId);
    const seatIds = await this.listOrderSeatIds(input.orderId);
    if (order === undefined || order.status !== (input.allowedStatus ?? "pending_payment")) {
      return { status: "duplicate", order, seatIds };
    }
    order.status = "paid";
    order.providerTxId = input.providerTxId;
    return { status: "applied", order, seatIds };
  }

  async markOrderFailed(orderId: string) {
    const order = this.orders.get(orderId);
    if (order === undefined || order.status !== "pending_payment") return undefined;
    order.status = "failed";
    return order;
  }

  async markOrderRefundPending(input: {
    orderId: string;
    providerTxId: string;
    fromStatus?: string;
    requestId?: string;
    reasonCode?: string;
  }): Promise<PaymentApplyOutcome> {
    this.refundPendingInputs.push(input);
    const order = this.orders.get(input.orderId);
    const seatIds = await this.listOrderSeatIds(input.orderId);
    if (order === undefined) return { status: "missing", seatIds };
    order.status = "refund_pending";
    order.providerTxId = input.providerTxId;
    return { status: "late_refunded", order, seatIds };
  }

  async markOrderRefunded() {
    return { status: "missing" as const };
  }
}

function makeOrder(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return {
    id: ORDER_ID,
    userId: USER_ID,
    showtimeId: SHOWTIME_ID,
    status: "pending_payment",
    totalCents: 1350,
    currency: "USD",
    providerTxId: null,
    ...overrides,
  };
}

function makeProvider(
  verify: () => Promise<VerifiedTransaction>,
): PaymentProvider {
  return {
    async createCheckout() {
      throw new Error("unused");
    },
    verifyTransaction: verify,
    async verifyByReference() {
      throw new Error("unused");
    },
    async refundTransaction() {
      return { providerRef: "r1", status: "success" };
    },
    verifyWebhookAuth() {
      return true;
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
  repository: FakeRepository,
  provider: PaymentProvider,
  logs = createTestPaymentLogs({ now: () => NOW }),
) {
  const holdStore = {
    release: async () => "RELEASED" as const,
    readHoldUserIds: async () => new Map<string, string>(),
  } as unknown as HoldStore;
  const cacheStore: CacheStore = {
    get: async () => null,
    set: async () => undefined,
    del: async () => 0,
  };
  const queue = createFakeRefundQueue();
  const worker = createPaymentsWebhookWorker({
    provider,
    repository,
    holdStore,
    cacheStore,
    queue,
    paymentLogs: logs.service,
  });
  return {
    logs,
    queue,
    process: () =>
      worker({ data: { eventKey: EVENT_ID, orderId: ORDER_ID, txRef: ORDER_ID }, attemptsMade: 0 } as never),
  };
}

describe("payment worker payment logs", () => {
  it("writes VERIFICATION_ATTEMPTED and VERIFICATION_FAILED when provider verification throws", async () => {
    const order = makeOrder();
    const repository = new FakeRepository(order);
    const provider = makeProvider(async () => {
      throw new HttpError(503, "provider down", "PROVIDER_UNAVAILABLE");
    });
    const { logs, process } = harness(repository, provider);

    await expect(process()).rejects.toThrow("provider down");

    expect(logs.repository.rows.map((row) => row.event)).toEqual([
      "VERIFICATION_ATTEMPTED",
      "VERIFICATION_FAILED",
    ]);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      providerTxId: "9001",
      actorType: "system",
      requestId: EVENT_ID,
      dedupeKey: null,
      metadata: { attempt: 1, seatCount: 1 },
    });
    expect(logs.repository.rows[1]).toMatchObject({
      event: "VERIFICATION_FAILED",
      fromStatus: "pending_payment",
      toStatus: "pending_payment",
      reasonCode: "provider_error",
      metadata: {
        attempt: 1,
        httpStatus: 503,
        providerMessageCode: "PROVIDER_UNAVAILABLE",
      },
      dedupeKey: null,
    });
  });

  it("writes exactly one VERIFICATION_FAILED row for a pending order amount mismatch", async () => {
    const order = makeOrder();
    const repository = new FakeRepository(order);
    const provider = makeProvider(async () => ({
      providerTxId: "9001",
      txRef: ORDER_ID,
      status: "successful",
      amountCents: 999,
      currency: "USD",
    }));
    const { logs, process } = harness(repository, provider);

    await process();

    expect(order.status).toBe("failed");
    expect(logs.repository.rows.map((row) => row.event)).toEqual([
      "VERIFICATION_ATTEMPTED",
      "VERIFICATION_FAILED",
    ]);
    expect(logs.repository.rows[1]).toMatchObject({
      event: "VERIFICATION_FAILED",
      fromStatus: "pending_payment",
      toStatus: "failed",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "amount_mismatch",
      actorType: "provider",
      dedupeKey: `verification-failed:${ORDER_ID}:9001`,
      metadata: {
        expectedAmountCents: 1350,
        receivedAmountCents: 999,
        expectedCurrency: "USD",
        receivedCurrency: "USD",
        providerStatus: "successful",
      },
    });
  });

  it("writes exactly one PAYMENT_NEEDS_REVIEW row for a failed order mismatch", async () => {
    const order = makeOrder({ status: "failed" });
    const repository = new FakeRepository(order);
    const provider = makeProvider(async () => ({
      providerTxId: "9001",
      txRef: ORDER_ID,
      status: "successful",
      amountCents: 999,
      currency: "USD",
    }));
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const { logs, queue, process } = harness(repository, provider);

    await process();
    await process();

    expect(order.status).toBe("failed");
    expect(queue.jobs).toEqual([]);
    expect(
      logs.repository.rows.filter((row) => row.event === "PAYMENT_NEEDS_REVIEW"),
    ).toHaveLength(1);
    expect(
      logs.repository.rows.find((row) => row.event === "PAYMENT_NEEDS_REVIEW"),
    ).toMatchObject({
      fromStatus: "failed",
      toStatus: "failed",
      reasonCode: "amount_mismatch",
      actorType: "provider",
      dedupeKey: `payment-needs-review:${ORDER_ID}`,
      metadata: {
        expectedAmountCents: 1350,
        receivedAmountCents: 999,
        expectedCurrency: "USD",
        receivedCurrency: "USD",
      },
    });
    errorSpy.mockRestore();
  });

  it("passes failed and expired status into the refund-pending transition", async () => {
    const failedOrder = makeOrder({ status: "failed" });
    const failedRepo = new FakeRepository(failedOrder);
    const provider = makeProvider(async () => ({
      providerTxId: "9001",
      txRef: ORDER_ID,
      status: "successful",
      amountCents: 1350,
      currency: "USD",
    }));
    const failedHarness = harness(failedRepo, provider);
    await failedHarness.process();
    expect(failedRepo.refundPendingInputs[0]).toEqual({
      orderId: ORDER_ID,
      providerTxId: "9001",
      fromStatus: "failed",
      requestId: EVENT_ID,
      reasonCode: "late_payment_on_failed_order",
    });
    expect(failedHarness.queue.jobs[0]?.reason).toBe("late_webhook_seat_taken");

    const expiredOrder = makeOrder({ status: "expired" });
    const expiredRepo = new FakeRepository(expiredOrder);
    expiredRepo.listBookedSeatIds = async () => [randomUUID()];
    const expiredHarness = harness(expiredRepo, provider);
    await expiredHarness.process();
    expect(expiredRepo.refundPendingInputs[0]).toMatchObject({
      orderId: ORDER_ID,
      providerTxId: "9001",
      fromStatus: "expired",
      requestId: EVENT_ID,
      reasonCode: "late_webhook_seat_taken",
    });
  });

  it("still pays the order when a best-effort log write outside a transaction fails", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const order = makeOrder();
    const repository = new FakeRepository(order);
    const provider = makeProvider(async () => ({
      providerTxId: "9001",
      txRef: ORDER_ID,
      status: "successful",
      amountCents: 1350,
      currency: "USD",
    }));
    const logs = createTestPaymentLogs({ now: () => NOW });
    logs.repository.failError = new Error("log store down");
    const { process } = harness(repository, provider, logs);

    await process();

    expect(order.status).toBe("paid");
    expect(repository.events.get(EVENT_ID)?.processedAt).toEqual(NOW);
    expect(errorSpy).toHaveBeenCalledWith("payment log write failed", {
      event: "VERIFICATION_ATTEMPTED",
      orderId: ORDER_ID,
      error: "log store down",
    });
  });
});
