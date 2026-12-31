import { afterEach, describe, expect, it, vi } from "vitest";

import type { Database } from "../../db/client.js";
import { logger } from "../../lib/logger.js";
import { createTicketSigner } from "../../lib/tickets.js";
import { createFakePaymentProvider } from "../../providers/payments/fake.js";
import type { HoldStore } from "../holds/store.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import { createTestPaymentLogs } from "../../test/paymentLogs.js";
import type { IdempotencyRecord, IdempotencyRepository } from "./idempotency.js";
import { createOrdersService } from "./service.js";
import type {
  CreateOrderInput,
  OrderRecord,
  OrdersRepository,
  SeatForOrder,
  ShowtimeForOrder,
} from "./types.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const SHOWTIME_ID = "33333333-3333-4333-8333-333333333333";
const SCREEN_ID = "44444444-4444-4444-8444-444444444444";
const SEAT_A = "55555555-5555-4555-8555-555555555555";
const SEAT_B = "66666666-6666-4666-8666-666666666666";
const ORDER_ID = "77777777-7777-4777-8777-777777777777";
const NOW = new Date("2026-12-20T10:00:00.000Z");

afterEach(() => {
  vi.useRealTimers();
});

class FakeIdempotencyRepository implements IdempotencyRepository {
  readonly rows = new Map<string, IdempotencyRecord>();
  readonly deleteCalls: string[] = [];

  private key(userId: string, key: string): string {
    return `${userId}:${key}`;
  }

  async insertInProgress(
    _db: Database,
    userId: string,
    key: string,
    requestHash: string,
  ): Promise<boolean> {
    const recordKey = this.key(userId, key);
    if (this.rows.has(recordKey)) return false;
    this.rows.set(recordKey, {
      status: "in_progress",
      requestHash,
      responseStatus: null,
      responseBody: null,
    });
    return true;
  }

  async get(
    _db: Database,
    userId: string,
    key: string,
  ): Promise<IdempotencyRecord | undefined> {
    return this.rows.get(this.key(userId, key));
  }

  async markCompleted(
    _db: Database,
    userId: string,
    key: string,
    requestHash: string,
    responseStatus: number,
    responseBody: unknown,
  ): Promise<void> {
    const recordKey = this.key(userId, key);
    const row = this.rows.get(recordKey);
    if (row !== undefined && row.requestHash === requestHash) {
      this.rows.set(recordKey, {
        ...row,
        status: "completed",
        responseStatus,
        responseBody,
      });
    }
  }

  async deleteInProgress(
    _db: Database,
    userId: string,
    key: string,
    requestHash: string,
  ): Promise<void> {
    const recordKey = this.key(userId, key);
    const row = this.rows.get(recordKey);
    if (
      row !== undefined &&
      row.status === "in_progress" &&
      row.requestHash === requestHash
    ) {
      this.rows.delete(recordKey);
      this.deleteCalls.push(recordKey);
    }
  }
}

function showtime(overrides: Partial<ShowtimeForOrder> = {}): ShowtimeForOrder {
  return {
    id: SHOWTIME_ID,
    screenId: SCREEN_ID,
    status: "scheduled",
    startsAt: new Date("2026-12-21T10:00:00.000Z"),
    priceCents: 1000,
    currency: "USD",
    ...overrides,
  };
}

function seatsForOrder(): SeatForOrder[] {
  return [
    { id: SEAT_A, screenId: SCREEN_ID, rowLabel: "A", seatNumber: 1 },
    { id: SEAT_B, screenId: SCREEN_ID, rowLabel: "A", seatNumber: 2 },
  ];
}

function order(input: CreateOrderInput): OrderRecord {
  return {
    id: input.id,
    userId: input.userId,
    showtimeId: input.showtimeId,
    status: "pending_payment",
    subtotalCents: input.subtotalCents,
    serviceFeeCents: input.serviceFeeCents,
    totalCents: input.totalCents,
    currency: input.currency,
    providerTxId: null,
    holdExpiresAt: input.holdExpiresAt,
    createdAt: NOW,
    updatedAt: NOW,
    seatIds: [...input.seatIds],
    seats: [
      { id: SEAT_A, rowLabel: "A", seatNumber: 1 },
      { id: SEAT_B, rowLabel: "A", seatNumber: 2 },
    ],
    showtime: {
      id: SHOWTIME_ID,
      screenId: SCREEN_ID,
      startsAt: new Date("2026-12-21T10:00:00.000Z"),
      status: "scheduled",
    },
  };
}

function makeRepository(overrides: Partial<OrdersRepository> = {}) {
  const record = order({
    id: ORDER_ID,
    userId: USER_ID,
    showtimeId: SHOWTIME_ID,
    seatIds: [SEAT_A, SEAT_B],
    subtotalCents: 2000,
    serviceFeeCents: 160,
    totalCents: 2160,
    currency: "USD",
    holdExpiresAt: new Date("2026-12-20T10:10:00.000Z"),
  });

  const repository: OrdersRepository = {
    findShowtime: vi.fn(async () => showtime()),
    findSeats: vi.fn(async () => seatsForOrder()),
    listSoldSeatIds: vi.fn(async () => []),
    hasOpenOrder: vi.fn(async () => false),
    createOrder: vi.fn(async (input) => ({ ...order(input), id: ORDER_ID })),
    findOrderForUser: vi.fn(async () => record),
    findOrderById: vi.fn(async () => record),
    markOrderFailed: vi.fn(async () => {
      record.status = "failed";
      return record;
    }),
    markOrderExpired: vi.fn(async () => undefined),
    listExpiredPendingOrders: vi.fn(async () => []),
    ...overrides,
  };
  return repository;
}

function makeHoldStore(overrides: Partial<HoldStore> = {}) {
  const store: HoldStore = {
    hold: vi.fn(async () => ({ status: "OK" as const, expiresAt: NOW })),
    release: vi.fn(async () => "RELEASED" as const),
    refresh: vi.fn(async () => "REFRESHED" as const),
    readHoldUserIds: vi.fn(async () =>
      new Map([
        [SEAT_A, USER_ID],
        [SEAT_B, USER_ID],
      ]),
    ),
    readHoldTtls: vi.fn(async () => new Map<string, number>()),
    deleteShowtimeHolds: vi.fn(async () => 0),
    holdKey: vi.fn((showtimeId: string, seatId: string) => `hold:${showtimeId}:${seatId}`),
    userSetKey: vi.fn((userId: string, showtimeId: string) => `holds:user:${userId}:${showtimeId}`),
    ...overrides,
  };
  return store;
}

function makeService(overrides: {
  repository?: OrdersRepository;
  holdStore?: HoldStore;
  idempotencyRepository?: IdempotencyRepository;
  provider?: ReturnType<typeof createFakePaymentProvider>;
  ticketSigner?: ReturnType<typeof createTicketSigner>;
  queue?: { enqueueExpireOrder: (data: { orderId: string }, options?: { delayMs?: number }) => Promise<void> };
  paymentLogs?: PaymentLogService;
} = {}) {
  return createOrdersService({
    db: {} as Database,
    repository: overrides.repository ?? makeRepository(),
    idempotencyRepository: overrides.idempotencyRepository ?? new FakeIdempotencyRepository(),
    holdStore: overrides.holdStore ?? makeHoldStore(),
    ticketSigner: overrides.ticketSigner,
    provider: overrides.provider ?? createFakePaymentProvider(),
    queue: overrides.queue as never,
    publicApiUrl: "https://api.matinee.test/",
    holdTtlSeconds: 600,
    currency: "USD",
    serviceFeePercent: 8,
    serviceFeeMinCents: 50,
    paymentLogs: overrides.paymentLogs,
    now: () => NOW,
  });
}

const checkoutInput = {
  userId: USER_ID,
  email: "user@example.com",
  showtimeId: SHOWTIME_ID,
  seatIds: [SEAT_A, SEAT_B],
  idempotencyKey: "checkout-key-1",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("orders service", () => {
  it("creates an order, refreshes holds, and returns a checkout link", async () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const repository = makeRepository();
    const holdStore = makeHoldStore();
    const provider = createFakePaymentProvider();
    const queue = { enqueueExpireOrder: vi.fn(async () => undefined) };
    const service = makeService({ repository, holdStore, provider, queue });

    const result = await service.checkout(checkoutInput);

    expect(result).toMatchObject({
      status: "pending_payment",
      subtotalCents: 2000,
      serviceFeeCents: 160,
      totalCents: 2160,
      currency: "USD",
      checkoutUrl: "https://checkout.test/matinee",
    });
    expect(provider.checkoutCalls).toHaveLength(1);
    expect(provider.checkoutCalls[0]).toMatchObject({
      txRef: result.orderId,
      amountCents: 2160,
      redirectUrl: "https://api.matinee.test/payments/return",
      customerEmail: "user@example.com",
    });
    expect(holdStore.refresh).toHaveBeenCalledWith(SHOWTIME_ID, [SEAT_A, SEAT_B], USER_ID);
    expect(queue.enqueueExpireOrder).toHaveBeenCalledWith(
      { orderId: result.orderId },
      { delayMs: 600000 },
    );
    expect(info).toHaveBeenCalledWith(
      "payment state change",
      expect.objectContaining({ from: "none", to: "pending_payment" }),
    );
  });

  it("replays a completed idempotency response without creating another order", async () => {
    const repository = makeRepository();
    const provider = createFakePaymentProvider();
    const service = makeService({ repository, provider });

    const first = await service.checkout(checkoutInput);
    const second = await service.checkout(checkoutInput);

    expect(second).toEqual(first);
    expect(repository.createOrder).toHaveBeenCalledTimes(1);
    expect(provider.checkoutCalls).toHaveLength(1);
  });

  it("rejects checkout when a seat is not held by the user", async () => {
    const repository = makeRepository();
    const provider = createFakePaymentProvider();
    const service = makeService({
      repository,
      provider,
      holdStore: makeHoldStore({
        readHoldUserIds: vi.fn(async () => new Map([[SEAT_A, USER_ID]])),
      }),
    });

    await expect(service.checkout(checkoutInput)).rejects.toMatchObject({
      status: 409,
      code: "HOLD_EXPIRED",
      details: { seatIds: [SEAT_B] },
    });
    expect(repository.createOrder).not.toHaveBeenCalled();
    expect(provider.checkoutCalls).toHaveLength(0);
  });

  it("fails the order when hold refresh loses ownership", async () => {
    const repository = makeRepository();
    const holdStore = makeHoldStore({
      refresh: vi.fn(async () => "NOT_OWNER" as const),
      readHoldUserIds: vi
        .fn(async () => new Map([[SEAT_A, USER_ID], [SEAT_B, USER_ID]]))
        .mockResolvedValueOnce(new Map([[SEAT_A, USER_ID], [SEAT_B, USER_ID]]))
        .mockResolvedValueOnce(new Map([[SEAT_A, USER_ID]])),
    });
    const provider = createFakePaymentProvider();
    const service = makeService({ repository, holdStore, provider });

    await expect(service.checkout(checkoutInput)).rejects.toMatchObject({
      status: 409,
      code: "HOLD_EXPIRED",
      details: { seatIds: [SEAT_B] },
    });
    expect(repository.markOrderFailed).toHaveBeenCalledWith(ORDER_ID);
    expect(holdStore.release).toHaveBeenCalledTimes(2);
    expect(provider.checkoutCalls).toHaveLength(0);
  });

  it("fails the order and releases holds when the provider fails", async () => {
    const repository = makeRepository();
    const holdStore = makeHoldStore();
    const provider = createFakePaymentProvider({ checkoutError: new Error("provider down") });
    const service = makeService({ repository, holdStore, provider });

    await expect(service.checkout(checkoutInput)).rejects.toMatchObject({
      status: 502,
      code: "PAYMENT_PROVIDER_UNAVAILABLE",
    });
    expect(repository.markOrderFailed).toHaveBeenCalledWith(ORDER_ID);
    expect(holdStore.release).toHaveBeenCalledTimes(2);
  });

  it("rejects checkout when the user already has an open order for the showtime", async () => {
    const repository = makeRepository({ hasOpenOrder: vi.fn(async () => true) });
    const provider = createFakePaymentProvider();
    const service = makeService({ repository, provider });

    await expect(service.checkout(checkoutInput)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_IN_PROGRESS",
    });
    expect(repository.createOrder).not.toHaveBeenCalled();
    expect(provider.checkoutCalls).toHaveLength(0);
  });

  it("rejects checkout when a seat belongs to another screen", async () => {
    const repository = makeRepository({
      findSeats: vi.fn(async () => [
        { id: SEAT_A, screenId: SCREEN_ID, rowLabel: "A", seatNumber: 1 },
        { id: SEAT_B, screenId: "99999999-9999-4999-8999-999999999999", rowLabel: "B", seatNumber: 1 },
      ]),
    });
    const provider = createFakePaymentProvider();
    const service = makeService({ repository, provider });

    await expect(service.checkout(checkoutInput)).rejects.toMatchObject({
      status: 404,
      code: "SEAT_NOT_FOUND",
    });
    expect(repository.createOrder).not.toHaveBeenCalled();
  });

  it("returns 404 for another user's order", async () => {
    const service = makeService({
      repository: makeRepository({
        findOrderForUser: vi.fn(async () => undefined),
      }),
    });

    await expect(
      service.getOrder({ userId: OTHER_USER_ID, orderId: ORDER_ID }),
    ).rejects.toMatchObject({ status: 404, code: "ORDER_NOT_FOUND" });
  });

  it("adds a signed ticket token only to a paid order", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T12:00:00.000Z"));
    const fixedNow = new Date();

    const secret = "test-ticket-secret-12345678901234567890";
    const signer = createTicketSigner({ secret });
    const pending = await makeService({ ticketSigner: signer }).getOrder({
      userId: USER_ID,
      orderId: ORDER_ID,
    });
    expect(pending.status).toBe("pending_payment");
    expect(pending.ticketToken).toBeUndefined();

    const startsAt = new Date(fixedNow.getTime() + 24 * 60 * 60 * 1000);
    const expectedExp = Math.floor((startsAt.getTime() + 24 * 60 * 60 * 1000) / 1000);
    const paid = {
      ...order({
        id: ORDER_ID,
        userId: USER_ID,
        showtimeId: SHOWTIME_ID,
        seatIds: [SEAT_A, SEAT_B],
        subtotalCents: 2000,
        serviceFeeCents: 160,
        totalCents: 2160,
        currency: "USD",
        holdExpiresAt: new Date(fixedNow.getTime() + 10 * 60 * 1000),
      }),
      showtime: showtime({ startsAt }),
      status: "paid" as const,
    };
    const result = await makeService({
      repository: makeRepository({
        findOrderForUser: vi.fn(async () => paid),
      }),
      ticketSigner: signer,
    }).getOrder({ userId: USER_ID, orderId: ORDER_ID });

    expect(result.status).toBe("paid");
    expect(result.ticketToken).toEqual(expect.any(String));
    await expect(signer.verify(result.ticketToken ?? "")).resolves.toMatchObject({
      status: "valid",
      claims: {
        orderId: ORDER_ID,
        showtimeId: SHOWTIME_ID,
        seatCount: 2,
        exp: expectedExp,
      },
    });
  });

  it("treats a ticket as expired once the fixed clock is past its expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T12:00:00.000Z"));
    const fixedNow = new Date();

    const secret = "test-ticket-secret-12345678901234567890";
    const signer = createTicketSigner({ secret });
    const startsAt = new Date(fixedNow.getTime() + 24 * 60 * 60 * 1000);
    const paid = {
      ...order({
        id: ORDER_ID,
        userId: USER_ID,
        showtimeId: SHOWTIME_ID,
        seatIds: [SEAT_A, SEAT_B],
        subtotalCents: 2000,
        serviceFeeCents: 160,
        totalCents: 2160,
        currency: "USD",
        holdExpiresAt: new Date(fixedNow.getTime() + 10 * 60 * 1000),
      }),
      showtime: showtime({ startsAt }),
      status: "paid" as const,
    };
    const result = await makeService({
      repository: makeRepository({
        findOrderForUser: vi.fn(async () => paid),
      }),
      ticketSigner: signer,
    }).getOrder({ userId: USER_ID, orderId: ORDER_ID });

    expect(result.ticketToken).toEqual(expect.any(String));

    vi.setSystemTime(new Date(startsAt.getTime() + 24 * 60 * 60 * 1000 + 1000));
    await expect(signer.verify(result.ticketToken ?? "")).resolves.toEqual({
      status: "expired",
    });
  });

  it("cancels a pending order and releases its holds", async () => {
    const repository = makeRepository();
    const holdStore = makeHoldStore();
    const service = makeService({ repository, holdStore });

    const result = await service.cancelOrder({ userId: USER_ID, orderId: ORDER_ID });

    expect(result.status).toBe("failed");
    expect(repository.markOrderFailed).toHaveBeenCalledWith(ORDER_ID);
    expect(holdStore.release).toHaveBeenCalledTimes(2);
  });

  it("writes one CHECKOUT_PROVIDER_ERROR row when the provider fails", async () => {
    const logs = createTestPaymentLogs({ now: () => NOW });
    const repository = makeRepository();
    const holdStore = makeHoldStore();
    const provider = createFakePaymentProvider({ checkoutError: new Error("provider down") });
    const service = makeService({ repository, holdStore, provider, paymentLogs: logs.service });

    await expect(
      service.checkout({ ...checkoutInput, requestId: "request-provider" }),
    ).rejects.toMatchObject({ status: 502, code: "PAYMENT_PROVIDER_UNAVAILABLE" });

    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "CHECKOUT_PROVIDER_ERROR",
      fromStatus: "pending_payment",
      toStatus: "failed",
      amountCents: 2160,
      currency: "USD",
      reasonCode: "provider_failed",
      actorType: "provider",
      requestId: "request-provider",
      dedupeKey: `checkout-provider-error:${ORDER_ID}`,
      metadata: { httpStatus: 502 },
    });
  });

  it("writes one ORDER_CANCELLED_BY_USER row when the customer cancels", async () => {
    const logs = createTestPaymentLogs({ now: () => NOW });
    const repository = makeRepository();
    const holdStore = makeHoldStore();
    const service = makeService({ repository, holdStore, paymentLogs: logs.service });

    const result = await service.cancelOrder({
      userId: USER_ID,
      orderId: ORDER_ID,
      requestId: "request-cancel",
    });

    expect(result.status).toBe("failed");
    expect(logs.repository.rows).toHaveLength(1);
    expect(logs.repository.rows[0]).toMatchObject({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "ORDER_CANCELLED_BY_USER",
      fromStatus: "pending_payment",
      toStatus: "failed",
      amountCents: 2160,
      currency: "USD",
      reasonCode: "customer_cancelled",
      actorType: "user",
      actorId: USER_ID,
      requestId: "request-cancel",
      dedupeKey: `order-cancelled-by-user:${ORDER_ID}`,
      metadata: { seatCount: 2 },
    });
  });

  it("does not fail cancellation when the best-effort payment log write fails", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const logs = createTestPaymentLogs({ now: () => NOW });
    logs.repository.failError = new Error("log store down");
    const repository = makeRepository();
    const holdStore = makeHoldStore();
    const service = makeService({ repository, holdStore, paymentLogs: logs.service });

    const result = await service.cancelOrder({ userId: USER_ID, orderId: ORDER_ID });

    expect(result.status).toBe("failed");
    expect(errorSpy).toHaveBeenCalledWith("payment log write failed", {
      event: "ORDER_CANCELLED_BY_USER",
      orderId: ORDER_ID,
      error: "log store down",
    });
  });

  it("rejects cancelling a paid order", async () => {
    const paid = { ...order({
      id: ORDER_ID,
      userId: USER_ID,
      showtimeId: SHOWTIME_ID,
      seatIds: [SEAT_A, SEAT_B],
      subtotalCents: 2000,
      serviceFeeCents: 160,
      totalCents: 2160,
      currency: "USD",
      holdExpiresAt: new Date("2026-12-20T10:10:00.000Z"),
    }), status: "paid" as const };
    const repository = makeRepository({
      findOrderForUser: vi.fn(async () => paid),
    });
    const holdStore = makeHoldStore();
    const service = makeService({ repository, holdStore });

    await expect(service.cancelOrder({ userId: USER_ID, orderId: ORDER_ID })).rejects.toMatchObject({
      status: 409,
      code: "ORDER_NOT_CANCELLABLE",
    });
    expect(holdStore.release).not.toHaveBeenCalled();
    expect(repository.markOrderFailed).not.toHaveBeenCalled();
  });
});

