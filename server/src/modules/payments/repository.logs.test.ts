import { describe, expect, it } from "vitest";

import { createFakePaymentDb } from "../../test/fakePaymentDb.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import { createPaymentRepository } from "./repository.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const SHOWTIME_ID = "33333333-3333-4333-8333-333333333333";
const SEAT_A = "44444444-4444-4444-8444-444444444444";
const SEAT_B = "55555555-5555-4555-8555-555555555555";

function setup(status: "pending_payment" | "expired" | "failed" | "refund_pending") {
  const fake = createFakePaymentDb({
    orders: [
      {
        id: ORDER_ID,
        userId: USER_ID,
        showtimeId: SHOWTIME_ID,
        status,
        totalCents: 1350,
        currency: "USD",
      },
    ],
    orderSeats: [
      { orderId: ORDER_ID, seatId: SEAT_A },
      { orderId: ORDER_ID, seatId: SEAT_B },
    ],
  });
  const logs = createTestPaymentLogs({ now: () => NOW });
  const repository = createPaymentRepository(fake.db, logs.service);
  return { fake, logs, repository };
}

describe("payment repository writes payment logs in transactions", () => {
  it("writes exactly one PAYMENT_CONFIRMED row inside the paid order transaction", async () => {
    const { fake, logs, repository } = setup("pending_payment");

    const outcome = await repository.applyPaidOrder({
      orderId: ORDER_ID,
      providerTxId: "9001",
      allowedStatus: "pending_payment",
      requestId: "event-1",
    });

    expect(outcome.status).toBe("applied");
    expect(fake.state.orders[0]?.status).toBe("paid");
    expect(fake.state.bookings).toHaveLength(2);
    expect(fake.state.ledgerEntries).toHaveLength(1);
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      providerTxId: "9001",
      event: "PAYMENT_CONFIRMED",
      fromStatus: "pending_payment",
      toStatus: "paid",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "webhook_verified",
      actorType: "provider",
      requestId: "event-1",
      dedupeKey: `payment-confirmed:${ORDER_ID}`,
      metadata: { seatCount: 2 },
      createdAt: NOW,
    });
    expect(logs.repository.executors[0]).toBeDefined();
  });

  it("writes exactly one LATE_PAYMENT_HONOURED row for an expired order", async () => {
    const { logs, repository } = setup("expired");

    const outcome = await repository.applyPaidOrder({
      orderId: ORDER_ID,
      providerTxId: "9002",
      allowedStatus: "expired",
      requestId: "event-2",
    });

    expect(outcome.status).toBe("applied");
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      event: "LATE_PAYMENT_HONOURED",
      fromStatus: "expired",
      toStatus: "paid",
      reasonCode: "late_webhook_honoured",
      dedupeKey: `late-payment-honoured:${ORDER_ID}`,
    });
  });

  it("rolls back the state change when the in-transaction log write fails", async () => {
    const { fake, logs, repository } = setup("pending_payment");
    logs.repository.failError = new Error("payment log insert failed");

    await expect(
      repository.applyPaidOrder({
        orderId: ORDER_ID,
        providerTxId: "9003",
        allowedStatus: "pending_payment",
        requestId: "event-3",
      }),
    ).rejects.toThrow("payment log insert failed");

    expect(fake.transactionRollbacks).toBe(1);
    expect(fake.state.orders[0]?.status).toBe("pending_payment");
    expect(fake.state.orders[0]?.providerTxId).toBeNull();
    expect(fake.state.bookings).toHaveLength(0);
    expect(fake.state.ledgerEntries).toHaveLength(0);
    expect(logs.repository.rows).toHaveLength(0);
  });

  it("writes PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED for a failed order", async () => {
    const { logs, repository } = setup("failed");

    const outcome = await repository.markOrderRefundPending({
      orderId: ORDER_ID,
      providerTxId: "9004",
      fromStatus: "failed",
      requestId: "event-4",
      reasonCode: "late_payment_on_failed_order",
    });

    expect(outcome.status).toBe("late_refunded");
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      event: "PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED",
      fromStatus: "failed",
      toStatus: "refund_pending",
      reasonCode: "late_payment_on_failed_order",
      dedupeKey: `payment-on-failed-order-refund-queued:${ORDER_ID}`,
    });
  });

  it("writes LATE_PAYMENT_REFUND_QUEUED for an expired order", async () => {
    const { logs, repository } = setup("expired");

    await repository.markOrderRefundPending({
      orderId: ORDER_ID,
      providerTxId: "9005",
      fromStatus: "expired",
      requestId: "event-5",
      reasonCode: "late_webhook_seat_taken",
    });

    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      event: "LATE_PAYMENT_REFUND_QUEUED",
      fromStatus: "expired",
      toStatus: "refund_pending",
      reasonCode: "late_webhook_seat_taken",
      dedupeKey: `late-payment-refund-queued:${ORDER_ID}`,
    });
  });

  it("writes REFUND_ACCEPTED in the refund transaction and blocks a repeat with the dedupe key", async () => {
    const { logs, repository } = setup("refund_pending");
    await logs.service.write({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "REFUND_ACCEPTED",
      actorType: "system",
      dedupeKey: `refund-accepted:${ORDER_ID}`,
    });

    const outcome = await repository.markOrderRefunded({
      orderId: ORDER_ID,
      providerRef: "refund-ref-1",
      providerTxId: "9006",
      requestId: "refund-job-1",
      reasonCode: "showtime_cancelled",
    });

    expect(outcome.status).toBe("refunded");
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      event: "REFUND_ACCEPTED",
      dedupeKey: `refund-accepted:${ORDER_ID}`,
    });
  });

  it("writes a complete REFUND_ACCEPTED row when none exists", async () => {
    const { logs, repository } = setup("refund_pending");

    const outcome = await repository.markOrderRefunded({
      orderId: ORDER_ID,
      providerRef: "refund-ref-2",
      providerTxId: "9007",
      requestId: "refund-job-2",
      reasonCode: "showtime_cancelled",
    });

    expect(outcome.status).toBe("refunded");
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      event: "REFUND_ACCEPTED",
      fromStatus: "refund_pending",
      toStatus: "refunded",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "showtime_cancelled",
      actorType: "system",
      requestId: "refund-job-2",
      dedupeKey: `refund-accepted:${ORDER_ID}`,
      metadata: { refundId: "refund-ref-2" },
    });
  });
});
