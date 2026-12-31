import type { Processor } from "bullmq";
import { describe, expect, it, vi } from "vitest";

import { logger } from "../../lib/logger.js";
import { REFUND_MAX_ATTEMPTS, type RefundJobData } from "../../jobs/refundsQueue.js";
import type {
  PaymentOrder,
  PaymentRepository,
  RefundOutcome,
} from "./types.js";
import { createPaymentsRefundWorker } from "./refundWorker.js";
import type { PaymentProvider } from "../../providers/payments/types.js";

function order(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return {
    id: "order-1",
    userId: "user-1",
    showtimeId: "showtime-1",
    status: "refund_pending",
    totalCents: 2160,
    currency: "USD",
    providerTxId: "123456",
    ...overrides,
  };
}

function job(): RefundJobData {
  return {
    kind: "refund-order",
    orderId: "order-1",
    providerTxId: "123456",
    amountCents: 2160,
    currency: "USD",
    reason: "late_webhook_seat_taken",
  };
}

function fakeRepository(current: PaymentOrder): PaymentRepository & {
  refunded: Array<{ orderId: string; providerRef: string; providerTxId: string }>;
  ledger: Array<{ amountCents: number; idempotencyRef: string; providerRef: string }>;
} {
  const refunded: Array<{ orderId: string; providerRef: string; providerTxId: string }> = [];
  const ledger: Array<{ amountCents: number; idempotencyRef: string; providerRef: string }> = [];
  return {
    refunded,
    ledger,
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
      refunded.push(input);
      if (current.status !== "refund_pending") {
        return { status: "duplicate", order: current };
      }
      current.status = "refunded";
      ledger.push({
        amountCents: -current.totalCents,
        idempotencyRef: `${current.id}:refund`,
        providerRef: input.providerRef,
      });
      return { status: "refunded", order: current };
    },
  };
}

function fakeProvider(resultStatus: string, message?: string): PaymentProvider {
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
    async refundTransaction() {
      return { providerRef: "refund-1", status: resultStatus, ...(message === undefined ? {} : { message }) };
    },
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

describe("payment refund worker", () => {
  it("marks the order refunded and writes a negative ledger row on acceptance", async () => {
    const current = order();
    const repository = fakeRepository(current);
    const worker: Processor<RefundJobData> = createPaymentsRefundWorker({
      provider: fakeProvider("success"),
      repository,
    });

    await worker({ data: job() } as never);

    expect(current.status).toBe("refunded");
    expect(repository.refunded).toEqual([
      {
        orderId: "order-1",
        providerRef: "refund-1",
        providerTxId: "123456",
        requestId: "refund-order-1",
        reasonCode: "late_webhook_seat_taken",
      },
    ]);
    expect(repository.ledger).toEqual([
      { amountCents: -2160, idempotencyRef: "order-1:refund", providerRef: "refund-1" },
    ]);
  });

  it("keeps the order refund pending and retries when the provider rejects", async () => {
    const current = order();
    const repository = fakeRepository(current);
    const worker: Processor<RefundJobData> = createPaymentsRefundWorker({
      provider: fakeProvider("error"),
      repository,
    });

    await expect(worker({ data: job() } as never)).rejects.toThrow(
      "refund rejected by provider",
    );
    expect(current.status).toBe("refund_pending");
    expect(repository.ledger).toEqual([]);
  });

  it("logs REFUND_STUCK on the final rejected attempt", async () => {
    const current = order();
    const repository = fakeRepository(current);
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const worker: Processor<RefundJobData> = createPaymentsRefundWorker({
      provider: fakeProvider("error", "refund not allowed in test mode"),
      repository,
    });

    await expect(
      worker({ data: job(), attemptsMade: REFUND_MAX_ATTEMPTS - 1 } as never),
    ).rejects.toThrow("refund rejected by provider");
    expect(current.status).toBe("refund_pending");
    expect(repository.refunded).toEqual([]);
    expect(repository.ledger).toEqual([]);
    expect(loggerSpy).toHaveBeenCalledWith("REFUND_STUCK", {
      orderId: "order-1",
      status: "error",
      message: "refund not allowed in test mode",
    });
    loggerSpy.mockRestore();
  });

  it("never refunds a paid order", async () => {
    const current = order({ status: "paid" });
    const repository = fakeRepository(current);
    const worker: Processor<RefundJobData> = createPaymentsRefundWorker({
      provider: fakeProvider("success"),
      repository,
    });

    await worker({ data: job() } as never);

    expect(repository.refunded).toEqual([]);
    expect(repository.ledger).toEqual([]);
  });

  it("does not refund when the job data does not match the order", async () => {
    const current = order();
    const repository = fakeRepository(current);
    const worker: Processor<RefundJobData> = createPaymentsRefundWorker({
      provider: fakeProvider("success"),
      repository,
    });

    await expect(
      worker({ data: { ...job(), amountCents: 999 } } as never),
    ).rejects.toThrow("refund job data does not match order");
    expect(repository.ledger).toEqual([]);
  });
});
