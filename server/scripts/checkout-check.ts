import { createHmac, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { and, eq, gt, sql } from "drizzle-orm";

import { getDatabase, getPool, closePool } from "../src/db/pool.js";
import { bookings, ledgerEntries, orderSeats, orders, refreshTokens, seats, showtimes, users } from "../src/db/schema.js";
import { closeRedis, createRedisAdapter, getRedis } from "../src/lib/redis.js";
import { createPasswordService } from "../src/lib/password.js";
import { createTokenIssuer } from "../src/lib/tokens.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import { createAuthService } from "../src/modules/auth/service.js";
import { createHoldsRepository } from "../src/modules/holds/repository.js";
import { createHoldsService } from "../src/modules/holds/service.js";
import { createHoldStore } from "../src/modules/holds/store.js";
import { createIdempotencyRepository } from "../src/modules/orders/idempotencyRepository.js";
import { createOrdersRepository } from "../src/modules/orders/repository.js";
import { createOrdersService } from "../src/modules/orders/service.js";
import { createPaymentLogRepository } from "../src/modules/paymentLogs/repository.js";
import { createPaymentLogService } from "../src/modules/paymentLogs/service.js";
import { createFlutterwaveProvider } from "../src/providers/payments/flutterwave.js";
import { logDatabaseError } from "./safeDatabaseError.js";
import { proofPassword } from "./proofPassword.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

function short(id: string): string {
  return `${id.slice(0, 8)}...`;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkPostgresReachable(): Promise<boolean> {
  try {
    await getPool().query("select 1");
    return true;
  } catch {
    return false;
  }
}

async function checkApiReachable(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode !== "start" && mode !== "finish") {
    throw new Error("Usage: tsx scripts/checkout-check.ts start | finish --order <id> [--tx <transaction_id>]");
  }

  const databaseUrl = process.env.DATABASE_URL;
  const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6390";
  const publicApiUrl = process.env.PUBLIC_API_URL ?? "http://127.0.0.1:3100";
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  getPool();
  const postgresReachable = await checkPostgresReachable();
  const apiReachable = postgresReachable ? await checkApiReachable(publicApiUrl) : false;
  if (!postgresReachable || !apiReachable) {
    console.log("Start Docker (docker compose up -d) and the server (npm run dev), then try again.");
    return;
  }

  const db = getDatabase();
  const paymentLogs = createPaymentLogService({
    repository: createPaymentLogRepository(db),
  });
  const redis = getRedis(redisUrl);
  const holdStore = createHoldStore({
    redis: {
      eval: createRedisAdapter(redis).eval,
      mget: (keys: string[]) => redis.mget(keys),
      pttl: (key: string) => redis.pttl(key),
    },
    ttlSeconds: Number(process.env.HOLD_TTL_SECONDS ?? 600),
    maxSeatsPerShowtime: Number(process.env.HOLD_MAX_SEATS_PER_SHOWTIME ?? 8),
  });

  if (mode === "start") {
    const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
    const secretHash = process.env.FLUTTERWAVE_SECRET_HASH;
    if (!secretKey || !secretHash) throw new Error("FLUTTERWAVE_SECRET_KEY and FLUTTERWAVE_SECRET_HASH are required for start mode");

    const authService = createAuthService({
      repository: createAuthRepository(db, db),
      passwords: createPasswordService(),
      tokens: createTokenIssuer({
        secret: process.env.JWT_ACCESS_SECRET ?? "dev-only-secret-change-me-please-32-chars",
        ttlSeconds: 900,
      }),
      refreshTtlDays: 30,
    });

    const [showtime] = await db
      .select({
        id: showtimes.id,
        screenId: showtimes.screenId,
        startsAt: showtimes.startsAt,
        priceCents: showtimes.priceCents,
      })
      .from(showtimes)
      .where(and(eq(showtimes.status, "scheduled"), gt(showtimes.startsAt, new Date())))
      .limit(1);
    if (!showtime) throw new Error("No future scheduled showtime found. Run db:seed first.");

    const seatRows = await db
      .select({ id: seats.id, rowLabel: seats.rowLabel, seatNumber: seats.seatNumber })
      .from(seats)
      .where(eq(seats.screenId, showtime.screenId))
      .limit(10);
    if (seatRows.length < 2) throw new Error("Not enough seats found for checkout proof.");

    const soldRows = await db.select({ seatId: bookings.seatId }).from(bookings).where(eq(bookings.showtimeId, showtime.id));
    const sold = new Set(soldRows.map((r) => r.seatId));
    const available = seatRows.filter((s) => !sold.has(s.id));
    if (available.length < 2) throw new Error("Not enough unsold seats for checkout proof.");

    const chosen = available.slice(0, 2);
    const email = `proof+checkout+${randomUUID()}@example.com`.toLowerCase();
    const password = proofPassword("checkout-customer");
    const signup = await authService.signup(email, password);

    const holdsService = createHoldsService({
      repository: createHoldsRepository(db, db),
      store: holdStore,
      admission: { check: async () => ({ admitted: true }) },
    });
    for (const seat of chosen) {
      await holdsService.createHold({ userId: signup.user.id, showtimeId: showtime.id, seatId: seat.id });
    }

    const provider = createFlutterwaveProvider({
      secretKey,
      secretHash,
    });
    const ordersService = createOrdersService({
      db,
      repository: createOrdersRepository(db, paymentLogs),
      idempotencyRepository: createIdempotencyRepository(),
      holdStore,
      provider,
      publicApiUrl,
      holdTtlSeconds: Number(process.env.HOLD_TTL_SECONDS ?? 600),
      currency: "USD",
      serviceFeePercent: Number(process.env.SERVICE_FEE_PERCENT ?? 8),
      serviceFeeMinCents: Number(process.env.SERVICE_FEE_MIN_CENTS ?? 50),
      paymentLogs,
    });

    const idempotencyKey = `proof-checkout-${randomUUID()}`;
    const result = await ordersService.checkout({
      userId: signup.user.id,
      email,
      showtimeId: showtime.id,
      seatIds: chosen.map((s) => s.id),
      idempotencyKey,
    });

    console.log("mode=start");
    console.log(`user=${short(signup.user.id)} email=${email}`);
    console.log(`showtime=${short(showtime.id)} startsAt=${showtime.startsAt.toISOString()}`);
    console.log(`seats=${chosen.map((s) => `${s.rowLabel}${s.seatNumber}(${short(s.id)})`).join(",")}`);
    console.log(`orderId=${result.orderId}`);
    console.log(`totalCents=${result.totalCents}`);
    console.log(`serviceFeeCents=${result.serviceFeeCents}`);
    console.log(`subtotalCents=${result.subtotalCents}`);
    console.log(`holdExpiresAt=${result.holdExpiresAt}`);
    console.log(`checkoutUrl=${result.checkoutUrl}`);
    if (process.argv.includes("--cancel")) {
      const cancelRes = await fetch(`${publicApiUrl.replace(/\/$/, "")}/orders/${result.orderId}/cancel`, {
        method: "POST",
        headers: { authorization: `Bearer ${signup.accessToken}` },
      });
      console.log(`cancelStatus=${cancelRes.status}`);
    }
    console.log("next=Open checkoutUrl in browser, pay with Flutterwave test card, then copy transaction_id from the return page URL.");
    return;
  }

  const orderId = argValue("--order");
  const txArg = argValue("--tx");
  if (!orderId) {
    throw new Error("finish mode requires --order <orderId>");
  }
  if (txArg !== undefined && !/^\d+$/.test(txArg)) {
    throw new Error("--tx must be the numeric Flutterwave transaction id, not the order id.");
  }
  const secretHash = process.env.FLUTTERWAVE_SECRET_HASH;
  if (!secretHash) throw new Error("FLUTTERWAVE_SECRET_HASH is required for finish mode");

  let txId: string;
  if (txArg !== undefined) {
    txId = txArg;
  } else {
    const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
    if (!secretKey) throw new Error("FLUTTERWAVE_SECRET_KEY is required to look up the transaction");
    const provider = createFlutterwaveProvider({ secretKey, secretHash });
    let verifiedId: string;
    try {
      verifiedId = (await provider.verifyByReference(orderId)).providerTxId;
    } catch {
      console.log("tx: not found");
      process.exitCode = 1;
      return;
    }
    if (!/^\d+$/.test(verifiedId)) {
      console.log("tx: not found");
      process.exitCode = 1;
      return;
    }
    txId = verifiedId;
    console.log("tx: found");
  }

  const [orderBefore] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!orderBefore) throw new Error("Order not found");
  console.log("mode=finish");
  console.log(`statusBefore=${orderBefore.status}`);

  const baseUrl = publicApiUrl;
  const webhookUrl = `${baseUrl.replace(/\/$/, "")}/webhooks/flutterwave`;
  const payload = {
    "event.type": "CARD_TRANSACTION",
    id: txId,
    txRef: orderId,
    status: "successful",
  };

  const wrong = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "verif-hash": "wrong-hash" },
    body: JSON.stringify(payload),
  });
  console.log(`wrongHashStatus=${wrong.status}`);

  const ok = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "verif-hash": secretHash },
    body: JSON.stringify(payload),
  });
  console.log(`webhookStatus=${ok.status}`);

  let status = "";
  for (let i = 0; i < 20; i++) {
    const rows = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    status = rows[0]?.status ?? "missing";
    if (status === "paid" || status === "refunded") break;
    await sleep(1000);
  }

  const [orderRow] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!orderRow) throw new Error("Order not found after webhook");

  const seatRows = await db
    .select({ rowLabel: seats.rowLabel, seatNumber: seats.seatNumber, seatId: seats.id })
    .from(bookings)
    .innerJoin(seats, eq(bookings.seatId, seats.id))
    .where(eq(bookings.orderId, orderId));
  const ledgerRows = await db
    .select({ type: ledgerEntries.type, amountCents: ledgerEntries.amountCents, providerRef: ledgerEntries.providerRef, idempotencyRef: ledgerEntries.idempotencyRef })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.orderId, orderId));

  const orderSeatRows = await db.select({ seatId: orderSeats.seatId }).from(orderSeats).where(eq(orderSeats.orderId, orderId));
  const holdKeys = orderSeatRows.map((s) => `hold:${orderRow.showtimeId}:${s.seatId}`);
  const holdExists = holdKeys.length === 0 ? [] : await redis.mget(holdKeys);
  const holdsGone = holdExists.every((v) => v === null);

  const sold = await db.select({ seatId: bookings.seatId }).from(bookings).where(eq(bookings.showtimeId, orderRow.showtimeId));

  console.log(`order=${short(orderId)} status=${orderRow.status} statusAfter=${orderRow.status} polled=${status}`);
  console.log(`bookings=${seatRows.map((s) => `${s.rowLabel}${s.seatNumber}`).join(",") || "(none)"}`);
  console.log(`ledgerCount=${ledgerRows.length}`);
  for (const row of ledgerRows) {
    console.log(`ledger type=${row.type} amountCents=${row.amountCents} providerRef=${(row.providerRef ?? "").slice(0, 6)}... idempotencyRef=${row.idempotencyRef ?? ""}`);
  }
  console.log(`holdsGone=${holdsGone}`);
  console.log(`soldSeatCountForShowtime=${sold.length}`);

  const replay = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "verif-hash": secretHash },
    body: JSON.stringify(payload),
  });
  await sleep(2000);
  const ledgerRowsAfter = await db
    .select({ id: ledgerEntries.id })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.orderId, orderId));
  console.log(`replayWebhookStatus=${replay.status}`);
  console.log(`ledgerCountAfterReplay=${ledgerRowsAfter.length}`);
}

main()
  .catch((error: unknown) => {
    logDatabaseError("database_error", error);
    if (error instanceof Error) process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool().catch(() => undefined);
    await closeRedis().catch(() => undefined);
  });
