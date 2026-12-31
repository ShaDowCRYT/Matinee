import { describe, expect, it, vi } from "vitest";

import { REFUND_MAX_ATTEMPTS, type RefundJobData } from "../../jobs/refundsQueue.js";
import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { PaymentProvider, RefundResult } from "../../providers/payments/types.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import { createPaymentsRefundWorker } from "../payments/refundWorker.js";
import type { PaymentOrder, PaymentRepository, RefundOutcome } from "../payments/types.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const ORDER_ID = "11111111-1111-4111-8111-111111111111";

function makeOrder(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return {
    id: ORDER_ID,
    userId: "22222222-2222-4222-8222-222222222222",
    showtimeId: "33333333-3333-4333-8333-333333333333",
    status: "refund_pending",
    totalCents: 1350,
    currency: "USD",
    providerTxId: "9001",
    ...overrides,
  };
}

const jobData: RefundJobData = {
  kind: "refund-order",
  orderId: ORDER_ID,
  providerTxId: "9001",
  amountCents: 1350,
  currency: "USD",
  reason: "showtime_cancelled",
};

function makeRepository(current: PaymentOrder) {
  const refundedInputs: Array<{
    orderId: string;
    providerRef: string;
    providerTxId: string;
    requestId?: string;
    reasonCode?: string;
  }> = [];
  const repository: PaymentRepository = {
    async insertEvent() {
      return "inserted";
    },
    async findEvent() {
      return undefined;
    },
    async markEventProcessed() {},
    async findOrderById() {
      return current;
    },
    async listOrderSeatIds() {
      return [];
    },
    async listBookedSeatIds() {
      return [];
    },
    async applyPaidOrder() {
      return { status: "duplicate", seatIds: [] };
    },
    async markOrderFailed() {
      return undefined;
    },
    async markOrderRefundPending() {
      return { status: "duplicate", order: current, seatIds: [] };
    },
    async markOrderRefunded(input): Promise<RefundOutcome> {
      refundedInputs.push(input);
      if (current.status !== "refund_pending") {
        return { status: "duplicate", order: current };
      }
      current.status = "refunded";
      return { status: "refunded", order: current };
    },
  };
  return { repository, refundedInputs };
}

function makeProvider(perform: () => Promise<RefundResult>): PaymentProvider {
  return {
    async createCheckout() {
      throw new Error("unused");
    },
    async verifyTransaction() {
      throw new Error("unused");
    },
    async verifyByReference() {
      throw new Error("unused");
    },
    refundTransaction: perform,
    verifyWebhookAuth() {
      return false;
    },
    parseWebhook() {
      return undefined;
    },
    describeIgnoredWebhook() {
      return { topLevelKeys: [], dataKeys: [] };
    },
  };
}

function job(options: { attemptsMade?: number; id?: string } = {}) {
  return {
    data: jobData,
    attemptsMade: options.attemptsMade ?? 0,
    id: options.id ?? `refund-${ORDER_ID}`,
  } as never;
}

describe("refund worker payment logs", () => {
  it("writes REFUND_REQUESTED and passes the request id into the accepted transaction", async () => {
    const current = makeOrder();
    const { repository, refundedInputs } = makeRepository(current);
    const logs = createTestPaymentLogs({ now: () => NOW });
    const worker = createPaymentsRefundWorker({
      provider: makeProvider(async () => ({ providerRef: "refund-1", status: "success" })),
      repository,
      paymentLogs: logs.service,
    });

    await worker(job());

    expect(current.status).toBe("refunded");
    expect(refundedInputs[0]).toEqual({
      orderId: ORDER_ID,
      providerRef: "refund-1",
      providerTxId: "9001",
      requestId: `refund-${ORDER_ID}`,
      reasonCode: "showtime_cancelled",
    });
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      providerTxId: "9001",
      event: "REFUND_REQUESTED",
      fromStatus: "refund_pending",
      toStatus: "refund_pending",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "showtime_cancelled",
      actorType: "system",
      requestId: `refund-${ORDER_ID}`,
      dedupeKey: `refund-requested:${ORDER_ID}:1`,
      metadata: {
        attempt: 1,
        refundId: `refund-${ORDER_ID}`,
        jobId: `refund-${ORDER_ID}`,
      },
    });
  });

  it("writes REFUND_REJECTED with a short code and no free-text provider message", async () => {
    const current = makeOrder();
    const { repository } = makeRepository(current);
    const logs = createTestPaymentLogs({ now: () => NOW });
    const worker = createPaymentsRefundWorker({
      provider: makeProvider(async () => ({
        providerRef: "refund-1",
        status: "error",
        message: "refund not allowed in test mode with sensitive details",
      })),
      repository,
      paymentLogs: logs.service,
    });

    await expect(worker(job())).rejects.toThrow("refund rejected by provider");

    const rejected = logs.repository.rows.find((row) => row.event === "REFUND_REJECTED");
    expect(rejected).toMatchObject({
      fromStatus: "refund_pending",
      toStatus: "refund_pending",
      reasonCode: "showtime_cancelled",
      actorType: "system",
      dedupeKey: `refund-rejected:${ORDER_ID}:1`,
      metadata: {
        attempt: 1,
        providerStatus: "error",
        providerMessageCode: "REFUND_REJECTED",
        refundId: `refund-${ORDER_ID}`,
      },
    });
    expect(JSON.stringify(logs.repository.rows)).not.toContain("not allowed in test mode");
  });

  it("writes REFUND_REJECTED and REFUND_STUCK on the final rejected attempt", async () => {
    const current = makeOrder();
    const { repository } = makeRepository(current);
    const logs = createTestPaymentLogs({ now: () => NOW });
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const worker = createPaymentsRefundWorker({
      provider: makeProvider(async () => ({
        providerRef: "refund-1",
        status: "error",
      })),
      repository,
      paymentLogs: logs.service,
    });

    await expect(
      worker(job({ attemptsMade: REFUND_MAX_ATTEMPTS - 1 })),
    ).rejects.toThrow("refund rejected by provider");

    expect(current.status).toBe("refund_pending");
    expect(logs.repository.rows.map((row) => row.event)).toEqual([
      "REFUND_REQUESTED",
      "REFUND_REJECTED",
      "REFUND_STUCK",
    ]);
    expect(logs.repository.rows[1]?.dedupeKey).toBe(
      `refund-rejected:${ORDER_ID}:${REFUND_MAX_ATTEMPTS}`,
    );
    expect(logs.repository.rows[2]).toMatchObject({
      event: "REFUND_STUCK",
      reasonCode: "refund_stuck",
      dedupeKey: `refund-stuck:${ORDER_ID}`,
      metadata: { attempt: REFUND_MAX_ATTEMPTS },
    });
    loggerSpy.mockRestore();
  });

  it("writes REFUND_REJECTED with a short error code when the provider call throws", async () => {
    const current = makeOrder();
    const { repository } = makeRepository(current);
    const logs = createTestPaymentLogs({ now: () => NOW });
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const worker = createPaymentsRefundWorker({
      provider: makeProvider(async () => {
        throw new HttpError(502, "upstream failed", "PROVIDER_REFUND_ERROR");
      }),
      repository,
      paymentLogs: logs.service,
    });

    await expect(worker(job())).rejects.toThrow("upstream failed");

    expect(logs.repository.rows.map((row) => row.event)).toEqual([
      "REFUND_REQUESTED",
      "REFUND_REJECTED",
    ]);
    expect(logs.repository.rows[1]).toMatchObject({
      event: "REFUND_REJECTED",
      metadata: {
        attempt: 1,
        providerStatus: "error",
        providerMessageCode: "PROVIDER_REFUND_ERROR",
        httpStatus: 502,
      },
    });
    loggerSpy.mockRestore();
  });

  it("still refunds when the best-effort REFUND_REQUESTED log write fails", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const current = makeOrder();
    const { repository, refundedInputs } = makeRepository(current);
    const logs = createTestPaymentLogs({ now: () => NOW });
    logs.repository.failError = new Error("log store down");
    const worker = createPaymentsRefundWorker({
      provider: makeProvider(async () => ({ providerRef: "refund-1", status: "success" })),
      repository,
      paymentLogs: logs.service,
    });

    await worker(job());

    expect(current.status).toBe("refunded");
    expect(refundedInputs).toHaveLength(1);
    expect(errorSpy).toHaveBeenCalledWith("payment log write failed", {
      event: "REFUND_REQUESTED",
      orderId: ORDER_ID,
      error: "log store down",
    });
  });
});
