import { describe, expect, it } from "vitest";

import { createFakePaymentDb } from "../../test/fakePaymentDb.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import { createOrdersRepository } from "./repository.js";
import type { CreateOrderInput } from "./types.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const SHOWTIME_ID = "33333333-3333-4333-8333-333333333333";
const SEAT_A = "44444444-4444-4444-8444-444444444444";
const SEAT_B = "55555555-5555-4555-8555-555555555555";

const input: CreateOrderInput = {
  id: ORDER_ID,
  userId: USER_ID,
  showtimeId: SHOWTIME_ID,
  seatIds: [SEAT_A, SEAT_B],
  subtotalCents: 2000,
  serviceFeeCents: 160,
  totalCents: 2160,
  currency: "USD",
  holdExpiresAt: new Date("2026-12-31T09:10:00.000Z"),
  requestId: "request-1",
};

describe("orders repository payment log", () => {
  it("writes CHECKOUT_INITIATED inside the order creation transaction", async () => {
    const fake = createFakePaymentDb();
    const logs = createTestPaymentLogs({ now: () => NOW });
    const repository = createOrdersRepository(fake.db, logs.service);

    const order = await repository.createOrder(input);

    expect(order.id).toBe(ORDER_ID);
    expect(fake.state.orders).toHaveLength(1);
    expect(fake.state.orderSeats).toHaveLength(2);
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "CHECKOUT_INITIATED",
      fromStatus: null,
      toStatus: "pending_payment",
      amountCents: 2160,
      currency: "USD",
      reasonCode: "checkout_created",
      actorType: "user",
      actorId: USER_ID,
      requestId: "request-1",
      dedupeKey: `checkout-initiated:${ORDER_ID}`,
      metadata: { seatCount: 2 },
      createdAt: NOW,
    });
    expect(logs.repository.executors[0]).toBeDefined();
  });

  it("rolls back the order when the in-transaction payment log write fails", async () => {
    const fake = createFakePaymentDb();
    const logs = createTestPaymentLogs({ now: () => NOW });
    logs.repository.failError = new Error("payment log insert failed");
    const repository = createOrdersRepository(fake.db, logs.service);

    await expect(repository.createOrder(input)).rejects.toThrow("payment log insert failed");

    expect(fake.transactionRollbacks).toBe(1);
    expect(fake.state.orders).toHaveLength(0);
    expect(fake.state.orderSeats).toHaveLength(0);
    expect(logs.repository.rows).toHaveLength(0);
  });
});
