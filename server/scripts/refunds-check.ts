import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { eq } from "drizzle-orm";

import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { checkDatabase, closePool, getDatabase, getReadDatabase } from "../src/db/pool.js";
import { ledgerEntries, orders, users } from "../src/db/schema.js";
import { createRefundQueue, createRefundWorker } from "../src/jobs/refundsQueue.js";
import { createRefundQueueAdapter, refundJobId } from "../src/jobs/refundsQueueAdapter.js";
import { createPasswordService } from "../src/lib/password.js";
import { checkRedis, closeRedis, createRedisAdapter, getRedis } from "../src/lib/redis.js";
import { createTicketSigner } from "../src/lib/tickets.js";
import { createTokenIssuer } from "../src/lib/tokens.js";
import { createRedisFixedWindowLimiter } from "../src/middleware/rateLimit.js";
import { createAdminRepository } from "../src/modules/admin/repository.js";
import { createAdminRouter } from "../src/modules/admin/routes.js";
import { createAdminService } from "../src/modules/admin/service.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { createAuthService } from "../src/modules/auth/service.js";
import type { AuthResult } from "../src/modules/auth/types.js";
import { createHoldStore } from "../src/modules/holds/store.js";
import { createIdempotencyRepository } from "../src/modules/orders/idempotencyRepository.js";
import { createOrdersRepository } from "../src/modules/orders/repository.js";
import { createOrdersRouter } from "../src/modules/orders/routes.js";
import { createOrdersService } from "../src/modules/orders/service.js";
import { createPaymentRepository } from "../src/modules/payments/repository.js";
import { createPaymentsRefundWorker } from "../src/modules/payments/refundWorker.js";
import { createPaymentLogRepository } from "../src/modules/paymentLogs/repository.js";
import { createPaymentLogService } from "../src/modules/paymentLogs/service.js";
import { createTicketsRepository } from "../src/modules/tickets/repository.js";
import { createTicketsRouter } from "../src/modules/tickets/routes.js";
import { createTicketsService } from "../src/modules/tickets/service.js";
import type { TicketVerificationResponse } from "../src/modules/tickets/types.js";
import { createFlutterwaveProvider } from "../src/providers/payments/flutterwave.js";
import type { PaymentProvider, RefundResult } from "../src/providers/payments/types.js";
import { logDatabaseError } from "./safeDatabaseError.js";
import { proofPassword } from "./proofPassword.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

const ADMIN_PASSWORD = proofPassword("refunds-admin");
const CUSTOMER_PASSWORD = proofPassword("checkout-customer");

interface HttpJsonResponse<T> {
  status: number;
  body: T;
}

interface OrderResponse {
  orderId: string;
  showtimeId: string;
  status: string;
  ticketToken?: string;
}

interface CancellationResponse {
  showtimeId: string;
  status: string;
  refundCount: number;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function short(value: string | null | undefined): string {
  if (value === null || value === undefined || value.length === 0) return "none";
  return `${value.slice(0, 8)}...`;
}

function safeMessage(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const normalized = value.replace(/[\r\n\t]/g, " ").trim();
  if (normalized.length === 0) return undefined;
  return normalized.slice(0, 200);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson<T>(
  url: string,
  options: { method: "GET" | "POST"; token?: string; body?: unknown } = {
    method: "GET",
  },
): Promise<HttpJsonResponse<T>> {
  const response = await fetch(url, {
    method: options.method,
    headers: {
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text.length === 0 ? undefined : JSON.parse(text);
  } catch {
    throw new Error(`Invalid response from ${new URL(url).pathname}`);
  }
  if (!response.ok) {
    const record = typeof parsed === "object" && parsed !== null ? parsed : {};
    const code =
      "code" in record && typeof record.code === "string" ? record.code : "UNKNOWN";
    throw new Error(`${options.method} ${new URL(url).pathname} failed: ${response.status} ${code}`);
  }
  return { status: response.status, body: parsed as T };
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error === undefined) resolve();
      else reject(error);
    });
  });
}

async function main(): Promise<void> {
  const orderId = argValue("--order");
  if (orderId === undefined || orderId.length === 0) {
    throw new Error("Usage: npm run refunds:check -- --order <orderId>");
  }
  if (env.FLUTTERWAVE_SECRET_KEY === undefined || env.FLUTTERWAVE_SECRET_HASH === undefined) {
    throw new Error("FLUTTERWAVE_SECRET_KEY and FLUTTERWAVE_SECRET_HASH are required");
  }

  const db = getDatabase();
  const paymentLogs = createPaymentLogService({
    repository: createPaymentLogRepository(db),
  });
  const redis = getRedis(env.REDIS_URL);
  const redisAdapter = createRedisAdapter(redis);
  const orderRows = await db
    .select({
      id: orders.id,
      userId: orders.userId,
      showtimeId: orders.showtimeId,
      status: orders.status,
      providerTxId: orders.providerTxId,
      totalCents: orders.totalCents,
      currency: orders.currency,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  const order = orderRows[0];
  if (order === undefined) {
    throw new Error("Order not found");
  }
  if (order.status !== "paid" || order.providerTxId === null) {
    throw new Error(`Order must be paid with a provider transaction ID; found ${order.status}`);
  }
  const customerRows = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, order.userId))
    .limit(1);
  const customerEmail = customerRows[0]?.email;
  if (customerEmail === undefined) {
    throw new Error("Order user not found");
  }

  const authService = createAuthService({
    repository: createAuthRepository(db, getReadDatabase()),
    passwords: createPasswordService(),
    tokens: createTokenIssuer({
      secret: env.JWT_ACCESS_SECRET ?? "dev-only-secret-change-me-please-32-chars",
      ttlSeconds: 900,
    }),
    refreshTtlDays: 30,
  });
  const limiter = createRedisFixedWindowLimiter(redisAdapter);
  const authRouter = createAuthRouter(authService, limiter);

  const adminEmail = `proof+refunds+${randomUUID()}@example.com`.toLowerCase();
  await db.insert(users).values({
    email: adminEmail,
    passwordHash: await createPasswordService().hash(ADMIN_PASSWORD),
    role: "admin",
  });

  const ticketSigner = createTicketSigner({
    secret: env.TICKET_SIGNING_SECRET ?? "dev-only-ticket-secret-change-me-please-32-chars",
  });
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

  const queuePrefix = `proof-refunds-${randomUUID()}`;
  const refundQueueRuntime = createRefundQueue({
    redisUrl: env.REDIS_URL,
    prefix: queuePrefix,
  });
  const refundQueue = createRefundQueueAdapter(refundQueueRuntime);

  const adminService = createAdminService({
    repository: createAdminRepository(db, paymentLogs),
    queue: refundQueue,
    holdStore,
    cacheStore: redis,
    paymentLogs,
  });
  const ordersService = createOrdersService({
    db,
    repository: createOrdersRepository(db, paymentLogs),
    idempotencyRepository: createIdempotencyRepository(),
    holdStore,
    ticketSigner,
    holdTtlSeconds: env.HOLD_TTL_SECONDS,
    currency: "USD",
    serviceFeePercent: env.SERVICE_FEE_PERCENT,
    serviceFeeMinCents: env.SERVICE_FEE_MIN_CENTS,
    paymentLogs,
  });
  const ticketsService = createTicketsService({
    repository: createTicketsRepository(db),
    signer: ticketSigner,
  });

  const app = createApp({
    checkDatabase,
    checkRedis: () => checkRedis(env.REDIS_URL),
    trustProxyHops: 0,
    authRouter,
    adminRouter: createAdminRouter(adminService, authService),
    ordersRouter: createOrdersRouter(ordersService, authService),
    ticketsRouter: createTicketsRouter(ticketsService, authService),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Proof server did not start");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  let refundWorkerRuntime:
    | ReturnType<typeof createRefundWorker>
    | undefined;
  try {
    const adminLogin = await requestJson<AuthResult>(`${baseUrl}/auth/login`, {
      method: "POST",
      body: { email: adminEmail, password: ADMIN_PASSWORD },
    });
    const customerLogin = await requestJson<AuthResult>(`${baseUrl}/auth/login`, {
      method: "POST",
      body: { email: customerEmail, password: CUSTOMER_PASSWORD },
    });
    const paidOrder = await requestJson<OrderResponse>(`${baseUrl}/orders/${orderId}`, {
      method: "GET",
      token: customerLogin.body.accessToken,
    });
    if (paidOrder.body.status !== "paid" || paidOrder.body.ticketToken === undefined) {
      throw new Error("Paid order response did not include a ticket token");
    }
    const ticketToken = paidOrder.body.ticketToken;

    const recordedRefunds: RefundResult[] = [];
    const baseProvider = createFlutterwaveProvider({
      secretKey: env.FLUTTERWAVE_SECRET_KEY,
      secretHash: env.FLUTTERWAVE_SECRET_HASH,
    });
    const recordingProvider: PaymentProvider = {
      ...baseProvider,
      async refundTransaction(input) {
        const result = await baseProvider.refundTransaction(input);
        recordedRefunds.push(result);
        return result;
      },
    };

    const cancellation = await requestJson<CancellationResponse>(
      `${baseUrl}/admin/showtimes/${paidOrder.body.showtimeId}/cancel`,
      { method: "POST", token: adminLogin.body.accessToken },
    );
    const queuedJob = await refundQueueRuntime.queue.getJob(refundJobId(orderId));
    if (queuedJob === undefined) {
      throw new Error("Refund job was not queued");
    }
    const queuedState = await queuedJob.getState();

    const pendingRows = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    const pendingStatus = pendingRows[0]?.status;

    const paymentRepository = createPaymentRepository(db, paymentLogs);
    refundWorkerRuntime = createRefundWorker(
      { redisUrl: env.REDIS_URL, prefix: queuePrefix },
      createPaymentsRefundWorker({
        provider: recordingProvider,
        repository: paymentRepository,
        paymentLogs,
      }),
    );
    await refundWorkerRuntime.worker.waitUntilReady();

    let outcome = "timeout";
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const currentRows = await db
        .select({ status: orders.status })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      if (currentRows[0]?.status === "refunded") {
        outcome = "refunded";
        break;
      }
      if (recordedRefunds.some((result) => result.status !== "success")) {
        outcome = "rejected";
        break;
      }
      await sleep(500);
    }

    const finalRows = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    const finalStatus = finalRows[0]?.status ?? "missing";
    const refundResult = recordedRefunds[0];

    const ledgerRows = await db
      .select({
        type: ledgerEntries.type,
        amountCents: ledgerEntries.amountCents,
        currency: ledgerEntries.currency,
        providerRef: ledgerEntries.providerRef,
        idempotencyRef: ledgerEntries.idempotencyRef,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.orderId, orderId))
      .orderBy(ledgerEntries.createdAt);
    const ledgerSumCents = ledgerRows.reduce((sum, row) => sum + row.amountCents, 0);

    const verification = await requestJson<TicketVerificationResponse>(
      `${baseUrl}/admin/tickets/verify`,
      {
        method: "POST",
        token: adminLogin.body.accessToken,
        body: { token: ticketToken },
      },
    );

    const secondCancellation = await requestJson<CancellationResponse>(
      `${baseUrl}/admin/showtimes/${paidOrder.body.showtimeId}/cancel`,
      { method: "POST", token: adminLogin.body.accessToken },
    );
    const afterSecondRows = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    const afterSecondLedgerRows = await db
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.orderId, orderId));

    const secondJob = await refundQueueRuntime.queue.getJob(refundJobId(orderId));

    console.log("script=refunds-check-pipeline");
    console.log(`order=${short(orderId)}`);
    console.log(`showtime=${short(paidOrder.body.showtimeId)}`);
    console.log(`amountCents=${order.totalCents}`);
    console.log(`currency=${order.currency}`);
    console.log(`cancelEndpointStatus=${cancellation.status}`);
    console.log(`cancelResponse=${cancellation.body.status}`);
    console.log(`refundCount=${cancellation.body.refundCount}`);
    console.log(`refundJobId=${queuedJob.id}`);
    console.log(`jobStateAfterCancel=${queuedState}`);
    console.log(`orderStatusAfterCancel=${pendingStatus}`);
    console.log(`providerCalls=${recordedRefunds.length}`);
    if (refundResult === undefined) {
      console.log("providerStatus=not_called");
    } else {
      console.log(`providerStatus=${refundResult.status}`);
      console.log(`providerRef=${short(refundResult.providerRef)}`);
      const message = safeMessage(refundResult.message);
      if (message !== undefined) {
        console.log(`providerMessage=${message}`);
      }
    }
    console.log(`orderStatusFinal=${finalStatus}`);
    console.log(`REFUND_STUCK=${outcome === "refunded" ? "no" : "yes"}`);
    for (const row of ledgerRows) {
      console.log(
        `ledger=${row.type} amountCents=${row.amountCents} ref=${short(row.providerRef)} idempotencyRef=${row.idempotencyRef}`,
      );
    }
    console.log(`ledgerSumCents=${ledgerSumCents}`);
    console.log(`verifyEndpointStatus=${verification.status}`);
    console.log(`ticketValid=${verification.body.valid}`);
    console.log(`ticketReason=${verification.body.reason ?? "none"}`);
    console.log(`secondCancelEndpointStatus=${secondCancellation.status}`);
    console.log(`secondCancelRefundCount=${secondCancellation.body.refundCount}`);
    console.log(`orderStatusAfterSecondCancel=${afterSecondRows[0]?.status ?? "missing"}`);
    console.log(`ledgerRowsAfterSecondCancel=${afterSecondLedgerRows.length}`);
    console.log(`refundJobIdAfterSecondCancel=${secondJob?.id ?? "none"}`);

    if (outcome !== "refunded") {
      process.exitCode = 1;
    }
  } finally {
    await refundWorkerRuntime?.close();
    await refundQueue.close();
    await closeServer(server);
    await closeRedis();
    await closePool();
  }
}

main()
  .catch((error: unknown) => {
    logDatabaseError("refunds_check_pipeline_error", error);
    if (error instanceof Error) process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
