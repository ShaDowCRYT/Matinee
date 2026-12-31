import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { PaymentQueue } from "../../jobs/paymentsQueueAdapter.js";
import { logger } from "../../lib/logger.js";
import { createFlutterwaveProvider } from "../../providers/payments/flutterwave.js";
import { createFakeRateLimiter, createTestPaymentLogs } from "../../test/paymentLogs.js";
import { createPaymentsService } from "../payments/service.js";
import type {
  PaymentOrder,
  PaymentRepository,
  WebhookEventRow,
} from "../payments/types.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");

class FakePaymentRepository implements PaymentRepository {
  readonly events = new Map<string, WebhookEventRow>();
  insertCalls = 0;

  async insertEvent(input: { eventId: string; payload: unknown }) {
    this.insertCalls += 1;
    if (this.events.has(input.eventId)) return "duplicate" as const;
    this.events.set(input.eventId, {
      eventId: input.eventId,
      provider: "flutterwave",
      payload: input.payload,
      receivedAt: NOW,
      processedAt: null,
    });
    return "inserted" as const;
  }

  async findEvent(eventId: string) {
    return this.events.get(eventId);
  }

  async markEventProcessed(eventId: string) {
    const event = this.events.get(eventId);
    if (event !== undefined) event.processedAt = NOW;
  }

  async findOrderById(): Promise<PaymentOrder | undefined> {
    return undefined;
  }

  async listOrderSeatIds(): Promise<string[]> {
    return [];
  }

  async listBookedSeatIds(): Promise<string[]> {
    return [];
  }

  async applyPaidOrder() {
    return { status: "duplicate" as const, seatIds: [] };
  }

  async markOrderFailed() {
    return undefined;
  }

  async markOrderRefundPending() {
    return { status: "duplicate" as const, seatIds: [] };
  }

  async markOrderRefunded() {
    return { status: "missing" as const };
  }
}

function makeBody() {
  const orderId = randomUUID();
  const txId = String(Date.now());
  return {
    orderId,
    txId,
    body: JSON.stringify({
      event: "charge.completed",
      data: {
        id: txId,
        tx_ref: orderId,
        status: "successful",
        amount: "13.50",
        currency: "USD",
      },
    }),
  };
}

function makeQueue(): PaymentQueue {
  return {
    async enqueueWebhook() {},
    async close() {},
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("webhook payment logging", () => {
  it("throttles rejected signatures to one row per minute per hashed IP", async () => {
    const logs = createTestPaymentLogs({ now: () => NOW });
    const limiter = createFakeRateLimiter();
    const service = createPaymentsService({
      provider: createFlutterwaveProvider({ secretKey: "unused", secretHash: "test-hash" }),
      queue: makeQueue(),
      repository: new FakePaymentRepository(),
      paymentLogs: logs.service,
      signatureRejectLimiter: limiter,
    });

    await expect(
      service.receiveWebhook("{}", { "verif-hash": "wrong" }, { ip: "203.0.113.10", requestId: "r1" }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      service.receiveWebhook("{}", { "verif-hash": "wrong" }, { ip: "203.0.113.10", requestId: "r2" }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      service.receiveWebhook("{}", { "verif-hash": "wrong" }, { ip: "203.0.113.11", requestId: "r3" }),
    ).rejects.toMatchObject({ status: 401 });

    expect(logs.repository.rows).toHaveLength(2);
    expect(logs.repository.rows[0]).toMatchObject({
      event: "WEBHOOK_SIGNATURE_REJECTED",
      reasonCode: "invalid_signature",
      actorType: "system",
      requestId: "r1",
      metadata: { httpStatus: 401 },
    });
    expect(logs.repository.rows[1]?.requestId).toBe("r3");
    const stored = JSON.stringify(logs.repository.rows);
    expect(stored).not.toContain("203.0.113.10");
    expect(stored).not.toContain("203.0.113.11");
    expect(limiter.keys).toHaveLength(3);
    expect(limiter.keys[0]?.key).toMatch(
      /^payment-log:webhook-signature-rejected:[0-9a-f]{16}$/,
    );
    expect(limiter.keys[0]?.key).not.toContain("203.0.113.10");
    expect(limiter.keys[0]).toMatchObject({ limit: 1, windowSeconds: 60 });
  });

  it("writes one WEBHOOK_RECEIVED row and one WEBHOOK_DUPLICATE row per duplicate delivery", async () => {
    const logs = createTestPaymentLogs({ now: () => NOW });
    const repository = new FakePaymentRepository();
    const service = createPaymentsService({
      provider: createFlutterwaveProvider({ secretKey: "unused", secretHash: "test-hash" }),
      queue: makeQueue(),
      repository,
      paymentLogs: logs.service,
    });
    const message = makeBody();

    const first = await service.receiveWebhook(message.body, { "verif-hash": "test-hash" }, { requestId: "r1" });
    const second = await service.receiveWebhook(message.body, { "verif-hash": "test-hash" }, { requestId: "r2" });
    repository.events.get(`charge.completed:${message.txId}:successful`)!.processedAt = NOW;
    const third = await service.receiveWebhook(message.body, { "verif-hash": "test-hash" }, { requestId: "r3" });

    expect(first.status).toBe("queued");
    expect(second.status).toBe("duplicate");
    expect(third.status).toBe("duplicate");
    expect(logs.repository.rows.map((row) => row.event)).toEqual([
      "WEBHOOK_RECEIVED",
      "WEBHOOK_DUPLICATE",
      "WEBHOOK_DUPLICATE",
    ]);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: message.orderId,
      txRef: message.orderId,
      providerTxId: message.txId,
      event: "WEBHOOK_RECEIVED",
      actorType: "provider",
      requestId: "r1",
      dedupeKey: `webhook-received:charge.completed:${message.txId}:successful`,
    });
    expect(logs.repository.rows[1]?.dedupeKey).toBeNull();
    expect(logs.repository.rows[2]?.dedupeKey).toBeNull();
  });

  it("never fails the webhook when a best-effort log write fails", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const logs = createTestPaymentLogs({ now: () => NOW });
    logs.repository.failError = new Error("log store down");
    const repository = new FakePaymentRepository();
    const service = createPaymentsService({
      provider: createFlutterwaveProvider({ secretKey: "unused", secretHash: "test-hash" }),
      queue: makeQueue(),
      repository,
      paymentLogs: logs.service,
    });
    const message = makeBody();

    const result = await service.receiveWebhook(message.body, { "verif-hash": "test-hash" });

    expect(result.status).toBe("queued");
    expect(repository.insertCalls).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith("payment log write failed", {
      event: "WEBHOOK_RECEIVED",
      orderId: message.orderId,
      error: "log store down",
    });
  });
});
