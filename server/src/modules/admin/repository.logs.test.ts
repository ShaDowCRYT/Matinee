import { describe, expect, it } from "vitest";

import { createFakePaymentDb } from "../../test/fakePaymentDb.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import { createAdminRepository } from "./repository.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const SHOWTIME_ID = "33333333-3333-4333-8333-333333333333";
const SCREEN_ID = "44444444-4444-4444-8444-444444444444";
const MOVIE_ID = "55555555-5555-4555-8555-555555555555";
const PAID_ORDER_ID = "11111111-1111-4111-8111-111111111111";
const PENDING_ORDER_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function setup() {
  const fake = createFakePaymentDb({
    showtimes: [{ id: SHOWTIME_ID, screenId: SCREEN_ID, movieId: MOVIE_ID, status: "scheduled" }],
    screens: [{ id: SCREEN_ID, cinemaId: "cinema-1" }],
    movies: [{ id: MOVIE_ID, tmdbId: 12345 }],
    orders: [
      {
        id: PAID_ORDER_ID,
        userId: "user-paid",
        showtimeId: SHOWTIME_ID,
        status: "paid",
        providerTxId: "9001",
        totalCents: 1350,
        currency: "USD",
      },
      {
        id: PENDING_ORDER_ID,
        userId: "user-pending",
        showtimeId: SHOWTIME_ID,
        status: "pending_payment",
        totalCents: 1350,
        currency: "USD",
      },
    ],
  });
  const logs = createTestPaymentLogs({ now: () => NOW });
  const repository = createAdminRepository(fake.db, logs.service);
  return { fake, logs, repository };
}

describe("admin cancellation payment log", () => {
  it("writes one SHOWTIME_CANCELLED_REFUND_QUEUED row inside the cancellation transaction", async () => {
    const { fake, logs, repository } = setup();

    const result = await repository.cancelShowtime(SHOWTIME_ID, {
      adminUserId: ADMIN_ID,
      requestId: "request-cancel-showtime",
    });

    expect(result?.newlyCancelled).toBe(true);
    expect(fake.state.showtimes[0]?.status).toBe("cancelled");
    expect(fake.state.orders.find((order) => order.id === PAID_ORDER_ID)?.status).toBe(
      "refund_pending",
    );
    expect(fake.state.orders.find((order) => order.id === PENDING_ORDER_ID)?.status).toBe(
      "failed",
    );
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: PAID_ORDER_ID,
      txRef: PAID_ORDER_ID,
      providerTxId: "9001",
      event: "SHOWTIME_CANCELLED_REFUND_QUEUED",
      fromStatus: "paid",
      toStatus: "refund_pending",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "showtime_cancelled",
      actorType: "admin",
      actorId: ADMIN_ID,
      requestId: "request-cancel-showtime",
      dedupeKey: `showtime-cancelled-refund-queued:${PAID_ORDER_ID}`,
      createdAt: NOW,
    });
    expect(logs.repository.executors[0]).toBeDefined();
  });

  it("rolls back the cancellation when the in-transaction payment log write fails", async () => {
    const { fake, logs, repository } = setup();
    logs.repository.failError = new Error("payment log insert failed");

    await expect(
      repository.cancelShowtime(SHOWTIME_ID, { adminUserId: ADMIN_ID }),
    ).rejects.toThrow("payment log insert failed");

    expect(fake.transactionRollbacks).toBe(1);
    expect(fake.state.showtimes[0]?.status).toBe("scheduled");
    expect(fake.state.orders.find((order) => order.id === PAID_ORDER_ID)?.status).toBe("paid");
    expect(fake.state.orders.find((order) => order.id === PENDING_ORDER_ID)?.status).toBe(
      "pending_payment",
    );
    expect(logs.repository.rows).toHaveLength(0);
  });
});
