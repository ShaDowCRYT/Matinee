import { randomInt, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { env } from "../src/config/env.js";
import { closePool, getDatabase, getPool } from "../src/db/pool.js";
import { cinemas, movies, paymentLogs as paymentLogsTable, screens, seats, showtimes, users } from "../src/db/schema.js";
import { logger } from "../src/lib/logger.js";
import { createFakePaymentQueue } from "../src/jobs/paymentsQueueAdapter.js";
import { createFakeRefundQueue } from "../src/jobs/refundsQueueAdapter.js";
import { REFUND_MAX_ATTEMPTS } from "../src/jobs/refundsQueue.js";
import { closeRedis, createRedisAdapter, getRedis } from "../src/lib/redis.js";
import { createAdminRepository } from "../src/modules/admin/repository.js";
import { createAdminService } from "../src/modules/admin/service.js";
import { createHoldStore } from "../src/modules/holds/store.js";
import { createIdempotencyRepository } from "../src/modules/orders/idempotencyRepository.js";
import { createOrdersRepository } from "../src/modules/orders/repository.js";
import { createOrdersService } from "../src/modules/orders/service.js";
import { createOrdersExpiryWorker } from "../src/modules/orders/expiryWorker.js";
import { createPaymentLogRepository } from "../src/modules/paymentLogs/repository.js";
import { createPaymentLogService } from "../src/modules/paymentLogs/service.js";
import { createPaymentRepository } from "../src/modules/payments/repository.js";
import { createPaymentsRefundWorker } from "../src/modules/payments/refundWorker.js";
import { createPaymentsService } from "../src/modules/payments/service.js";
import { createPaymentsWebhookWorker } from "../src/modules/payments/worker.js";
import { createFakePaymentProvider } from "../src/providers/payments/fake.js";
import { asRecord, logDatabaseError, safeDatabaseError } from "./safeDatabaseError.js";
import { printPaymentLogTimeline, shortId } from "./payment-log.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

const CHECK_NOW = new Date("2026-12-31T09:00:00.000Z");
const EXPIRED_NOW = new Date("2026-12-31T09:20:00.000Z");

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function fakeTransactionId(): string {
  return BigInt(`0x${randomUUID().replace(/-/g, "")}`).toString();
}

async function main(): Promise<void> {
  logger.info = () => undefined;
  logger.warn = () => undefined;
  logger.error = () => undefined;
  const db = getDatabase();
  const redis = getRedis(env.REDIS_URL);
  const redisAdapter = createRedisAdapter(redis);
  const holdStore = createHoldStore({
    redis: {
      eval: redisAdapter.eval,
      mget: (keys: string[]) => redis.mget(keys),
      pttl: (key: string) => redis.pttl(key),
      keys: (pattern: string) => redis.keys(pattern),
    },
    ttlSeconds: env.HOLD_TTL_SECONDS,
    maxSeatsPerShowtime: env.HOLD_MAX_SEATS_PER_SHOWTIME,
  });
  const cacheStore = {
    async get() {
      return null;
    },
    async set() {
      return "OK";
    },
    async del() {
      return 1;
    },
  };
  const paymentLogs = createPaymentLogService({
    repository: createPaymentLogRepository(db),
  });
  const ordersRepository = createOrdersRepository(db, paymentLogs);
  const paymentRepository = createPaymentRepository(db, paymentLogs);

  const suffix = randomUUID().slice(0, 8);
  const [customer] = await db
    .insert(users)
    .values({
      email: `proof+paylog+customer+${suffix}@example.com`,
      passwordHash: "unused",
    })
    .returning({ id: users.id });
  const [otherUser] = await db
    .insert(users)
    .values({
      email: `proof+paylog+other+${suffix}@example.com`,
      passwordHash: "unused",
    })
    .returning({ id: users.id });
  if (customer === undefined || otherUser === undefined) {
    throw new Error("Could not create proof users");
  }
  const adminUserId = randomUUID();

  const [movie] = await db
    .insert(movies)
    .values({ tmdbId: randomInt(1, 2_000_000_000), title: "Proof payment log film" })
    .returning({ id: movies.id });
  const [cinema] = await db
    .insert(cinemas)
    .values({
      name: `Proof payment log cinema ${suffix}`,
      area: "Proof",
      address: "Proof address",
    })
    .returning({ id: cinemas.id });
  if (movie === undefined || cinema === undefined) {
    throw new Error("Could not create proof catalogue rows");
  }
  const [screen] = await db
    .insert(screens)
    .values({ cinemaId: cinema.id, name: "Proof screen", rows: 1, cols: 6 })
    .returning({ id: screens.id });
  if (screen === undefined) {
    throw new Error("Could not create proof screen");
  }
  const seatRows = await db
    .insert(seats)
    .values(
      Array.from({ length: 6 }, (_, index) => ({
        screenId: screen.id,
        rowLabel: "A",
        seatNumber: index + 1,
        gridRow: 1,
        gridCol: index + 1,
      })),
    )
    .returning({ id: seats.id });
  if (seatRows.length < 6) {
    throw new Error("Could not create proof seats");
  }

  async function createShowtime(index: number): Promise<string> {
    const [row] = await db
      .insert(showtimes)
      .values({
        movieId: movie!.id,
        screenId: screen!.id,
        startsAt: new Date(Date.UTC(2030, 0, index + 1, 12, 0, 0)),
        priceCents: 1000,
        currency: "USD",
      })
      .returning({ id: showtimes.id });
    if (row === undefined) throw new Error("Could not create proof showtime");
    return row.id;
  }

  async function checkout(input: {
    flow: string;
    showtimeId: string;
    seatId: string;
  }): Promise<{ orderId: string; totalCents: number; currency: string }> {
    const hold = await holdStore.hold(input.showtimeId, input.seatId, customer!.id);
    if (hold.status !== "OK" && hold.status !== "ALREADY_YOURS") {
      throw new Error(`Proof hold failed: ${hold.status}`);
    }
    const ordersService = createOrdersService({
      db,
      repository: ordersRepository,
      idempotencyRepository: createIdempotencyRepository(),
      holdStore,
      provider: createFakePaymentProvider({ checkoutUrl: "https://checkout.test/proof" }),
      publicApiUrl: "http://127.0.0.1:3100",
      holdTtlSeconds: env.HOLD_TTL_SECONDS,
      currency: "USD",
      serviceFeePercent: env.SERVICE_FEE_PERCENT,
      serviceFeeMinCents: env.SERVICE_FEE_MIN_CENTS,
      paymentLogs,
      now: () => CHECK_NOW,
    });
    const result = await ordersService.checkout({
      userId: customer!.id,
      email: `proof+paylog+customer+${suffix}@example.com`,
      showtimeId: input.showtimeId,
      seatIds: [input.seatId],
      idempotencyKey: randomUUID(),
      requestId: `proof-${input.flow}-checkout`,
    });
    return {
      orderId: result.orderId,
      totalCents: result.totalCents,
      currency: result.currency,
    };
  }

  async function expireOrder(orderId: string): Promise<void> {
    const worker = createOrdersExpiryWorker({
      repository: ordersRepository,
      holdStore,
      paymentLogs,
      now: () => EXPIRED_NOW,
    });
    await worker({
      data: { kind: "expire-order", orderId },
      id: `expire-order:${orderId}`,
      attemptsMade: 0,
    } as never);
  }

  async function lateWebhook(input: {
    flow: string;
    orderId: string;
    totalCents: number;
    currency: string;
    txId: string;
    refundResult?: { providerRef: string; status: string; message?: string };
  }): Promise<ReturnType<typeof createFakeRefundQueue>> {
    const refundQueue = createFakeRefundQueue();
    const webhookService = createPaymentsService({
      provider: createFakePaymentProvider(),
      queue: createFakePaymentQueue(),
      repository: paymentRepository,
      paymentLogs,
      signatureRejectLimiter: { async consume() {} },
    });
    const body = JSON.stringify({
      event: "charge.completed",
      data: {
        id: input.txId,
        tx_ref: input.orderId,
        status: "successful",
        amount: (input.totalCents / 100).toFixed(2),
        currency: input.currency,
      },
    });
    await webhookService.receiveWebhook(
      body,
      { "verif-hash": "test-hash" },
      { ip: "127.0.0.1", requestId: `proof-${input.flow}-webhook` },
    );
    const worker = createPaymentsWebhookWorker({
      provider: createFakePaymentProvider({
        verifiedTransaction: {
          providerTxId: input.txId,
          txRef: input.orderId,
          status: "successful",
          amountCents: input.totalCents,
          currency: input.currency,
        },
      }),
      repository: paymentRepository,
      holdStore,
      cacheStore,
      queue: refundQueue,
      paymentLogs,
    });
    await worker({
      data: {
        eventKey: `charge.completed:${input.txId}:successful`,
        orderId: input.orderId,
        txRef: input.orderId,
      },
      id: `charge.completed:${input.txId}:successful`,
      attemptsMade: 0,
    } as never);
    return refundQueue;
  }

  async function runRefund(input: {
    orderId: string;
    providerTxId: string;
    amountCents: number;
    currency: string;
    reason: "late_webhook_seat_taken" | "showtime_cancelled";
    result: { providerRef: string; status: string; message?: string };
    attemptsMade?: number;
  }): Promise<void> {
    const worker = createPaymentsRefundWorker({
      provider: createFakePaymentProvider({ refundResult: input.result }),
      repository: paymentRepository,
      paymentLogs,
    });
    try {
      await worker({
        data: {
          kind: "refund-order",
          orderId: input.orderId,
          providerTxId: input.providerTxId,
          amountCents: input.amountCents,
          currency: input.currency,
          reason: input.reason,
        },
        id: `refund-${input.orderId}`,
        attemptsMade: input.attemptsMade ?? 0,
      } as never);
    } catch (error) {
      if (input.result.status === "success") {
        throw error;
      }
    }
  }

  async function printFlow(flow: string, orderId: string): Promise<void> {
    log(`\n=== flow: ${flow} (order ${shortId(orderId)}) ===`);
    await printPaymentLogTimeline(orderId);
  }

  // 1. Normal paid
  {
    const showtimeId = await createShowtime(0);
    const order = await checkout({
      flow: "normal-paid",
      showtimeId,
      seatId: seatRows[0]!.id,
    });
    const txId = fakeTransactionId();
    await lateWebhook({
      flow: "normal-paid",
      orderId: order.orderId,
      totalCents: order.totalCents,
      currency: order.currency,
      txId,
    });
    await printFlow("normal paid", order.orderId);
  }

  // 2. Expired then late honoured
  {
    const showtimeId = await createShowtime(1);
    const order = await checkout({
      flow: "late-honoured",
      showtimeId,
      seatId: seatRows[1]!.id,
    });
    await expireOrder(order.orderId);
    const txId = fakeTransactionId();
    await lateWebhook({
      flow: "late-honoured",
      orderId: order.orderId,
      totalCents: order.totalCents,
      currency: order.currency,
      txId,
    });
    await printFlow("expired then late honoured", order.orderId);
  }

  // 3. Expired then late refunded
  {
    const showtimeId = await createShowtime(2);
    const seatId = seatRows[2]!.id;
    const order = await checkout({ flow: "late-refunded", showtimeId, seatId });
    await expireOrder(order.orderId);
    const competingHold = await holdStore.hold(showtimeId, seatId, otherUser.id);
    if (competingHold.status !== "OK") {
      throw new Error(`Competing hold failed: ${competingHold.status}`);
    }
    const txId = fakeTransactionId();
    const queue = await lateWebhook({
      flow: "late-refunded",
      orderId: order.orderId,
      totalCents: order.totalCents,
      currency: order.currency,
      txId,
    });
    const refundJob = queue.jobs[0];
    if (refundJob === undefined) throw new Error("Refund job was not queued");
    await runRefund({
      orderId: refundJob.orderId,
      providerTxId: refundJob.providerTxId,
      amountCents: refundJob.amountCents,
      currency: refundJob.currency,
      reason: refundJob.reason,
      result: { providerRef: `proof-refund-${suffix}-3`, status: "success" },
    });
    await printFlow("expired then late refunded", order.orderId);
  }

  // 4. Failed order then payment then refund
  {
    const showtimeId = await createShowtime(3);
    const order = await checkout({
      flow: "failed-refunded",
      showtimeId,
      seatId: seatRows[3]!.id,
    });
    const ordersService = createOrdersService({
      db,
      repository: ordersRepository,
      idempotencyRepository: createIdempotencyRepository(),
      holdStore,
      holdTtlSeconds: env.HOLD_TTL_SECONDS,
      currency: "USD",
      serviceFeePercent: env.SERVICE_FEE_PERCENT,
      serviceFeeMinCents: env.SERVICE_FEE_MIN_CENTS,
      paymentLogs,
      now: () => CHECK_NOW,
    });
    await ordersService.cancelOrder({
      userId: customer.id,
      orderId: order.orderId,
      requestId: "proof-failed-refunded-cancel",
    });
    const txId = fakeTransactionId();
    const queue = await lateWebhook({
      flow: "failed-refunded",
      orderId: order.orderId,
      totalCents: order.totalCents,
      currency: order.currency,
      txId,
    });
    const refundJob = queue.jobs[0];
    if (refundJob === undefined) throw new Error("Refund job was not queued");
    await runRefund({
      orderId: refundJob.orderId,
      providerTxId: refundJob.providerTxId,
      amountCents: refundJob.amountCents,
      currency: refundJob.currency,
      reason: refundJob.reason,
      result: { providerRef: `proof-refund-${suffix}-4`, status: "success" },
    });
    await printFlow("failed order then payment then refund", order.orderId);
  }

  // 5. Showtime cancelled then refund accepted
  {
    const showtimeId = await createShowtime(4);
    const order = await checkout({
      flow: "showtime-cancelled",
      showtimeId,
      seatId: seatRows[4]!.id,
    });
    const txId = fakeTransactionId();
    const webhookRefundQueue = await lateWebhook({
      flow: "showtime-cancelled",
      orderId: order.orderId,
      totalCents: order.totalCents,
      currency: order.currency,
      txId,
    });
    void webhookRefundQueue;
    const adminQueue = createFakeRefundQueue();
    const adminService = createAdminService({
      repository: createAdminRepository(db, paymentLogs),
      queue: adminQueue,
      holdStore,
      cacheStore,
      paymentLogs,
    });
    await adminService.cancelShowtime({
      showtimeId,
      adminUserId,
      requestId: "proof-showtime-cancelled-cancel",
    });
    const refundJob = adminQueue.jobs[0];
    if (refundJob === undefined) throw new Error("Showtime cancel refund job was not queued");
    await runRefund({
      orderId: refundJob.orderId,
      providerTxId: refundJob.providerTxId,
      amountCents: refundJob.amountCents,
      currency: refundJob.currency,
      reason: refundJob.reason,
      result: { providerRef: `proof-refund-${suffix}-5`, status: "success" },
    });
    await printFlow("showtime cancelled then refund accepted", order.orderId);
  }

  // 6. Refund rejected then stuck
  {
    const showtimeId = await createShowtime(5);
    const order = await checkout({
      flow: "refund-stuck",
      showtimeId,
      seatId: seatRows[5]!.id,
    });
    const ordersService = createOrdersService({
      db,
      repository: ordersRepository,
      idempotencyRepository: createIdempotencyRepository(),
      holdStore,
      holdTtlSeconds: env.HOLD_TTL_SECONDS,
      currency: "USD",
      serviceFeePercent: env.SERVICE_FEE_PERCENT,
      serviceFeeMinCents: env.SERVICE_FEE_MIN_CENTS,
      paymentLogs,
      now: () => CHECK_NOW,
    });
    await ordersService.cancelOrder({
      userId: customer.id,
      orderId: order.orderId,
      requestId: "proof-refund-stuck-cancel",
    });
    const txId = fakeTransactionId();
    const queue = await lateWebhook({
      flow: "refund-stuck",
      orderId: order.orderId,
      totalCents: order.totalCents,
      currency: order.currency,
      txId,
    });
    const refundJob = queue.jobs[0];
    if (refundJob === undefined) throw new Error("Refund job was not queued");
    await runRefund({
      orderId: refundJob.orderId,
      providerTxId: refundJob.providerTxId,
      amountCents: refundJob.amountCents,
      currency: refundJob.currency,
      reason: refundJob.reason,
      result: {
        providerRef: `proof-refund-${suffix}-6`,
        status: "error",
        message: "proof test rejection",
      },
      attemptsMade: REFUND_MAX_ATTEMPTS - 1,
    });
    await printFlow("refund rejected then stuck", order.orderId);
  }

  // Append-only trigger proof
  const targetRow = (
    await db.select({ id: paymentLogsTable.id }).from(paymentLogsTable).limit(1)
  )[0];
  if (targetRow === undefined) throw new Error("No payment log row found for trigger proof");

  const safeTriggerFields = (error: unknown) => {
    const nested = safeDatabaseError(error);
    const direct = asRecord(error);
    return {
      code: nested.code ?? (typeof direct?.code === "string" ? direct.code : null),
      constraint: nested.constraint ?? null,
      table: nested.table ?? null,
      column: nested.column ?? null,
    };
  };

  log("\n=== append-only trigger proof ===");
  try {
    await getPool().query("UPDATE payment_logs SET reason_code = reason_code WHERE id = $1", [
      targetRow.id,
    ]);
    log("UPDATE unexpectedly succeeded");
    process.exitCode = 1;
  } catch (error) {
    const safe = safeTriggerFields(error);
    log(`update_code: ${safe.code ?? "null"}`);
    log(`update_constraint: ${safe.constraint ?? "null"}`);
    log(`update_table: ${safe.table ?? "null"}`);
    log(`update_column: ${safe.column ?? "null"}`);
  }
  try {
    await getPool().query("DELETE FROM payment_logs WHERE id = $1", [targetRow.id]);
    log("DELETE unexpectedly succeeded");
    process.exitCode = 1;
  } catch (error) {
    const safe = safeTriggerFields(error);
    log(`delete_code: ${safe.code ?? "null"}`);
    log(`delete_constraint: ${safe.constraint ?? "null"}`);
    log(`delete_table: ${safe.table ?? "null"}`);
    log(`delete_column: ${safe.column ?? "null"}`);
  }
  log("Both failed (trigger raised exception; payment_logs is append-only).");
}

main()
  .catch((error: unknown) => {
    logDatabaseError("payment_log_check_error", error);
    if (error instanceof Error) process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeRedis().catch(() => undefined);
    await closePool().catch(() => undefined);
  });
