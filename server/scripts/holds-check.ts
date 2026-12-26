import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { and, eq, gt } from "drizzle-orm";

import { getDatabase, getPool, closePool } from "../src/db/pool.js";
import { bookings, refreshTokens, seats, showtimes, users } from "../src/db/schema.js";
import { closeRedis, createRedisAdapter, getRedis } from "../src/lib/redis.js";
import { createPasswordService } from "../src/lib/password.js";
import { createTokenIssuer } from "../src/lib/tokens.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import { createAuthService } from "../src/modules/auth/service.js";
import { createHoldsRepository } from "../src/modules/holds/repository.js";
import { createHoldsService } from "../src/modules/holds/service.js";
import { createHoldStore } from "../src/modules/holds/store.js";
import { logDatabaseError } from "./safeDatabaseError.js";
import { proofPassword } from "./proofPassword.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

function short(id: string): string {
  return id.slice(0, 8);
}

async function main(): Promise<void> {
  getPool();
  const db = getDatabase();
  const redis = getRedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6390");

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
    .select({ id: showtimes.id, screenId: showtimes.screenId })
    .from(showtimes)
    .where(and(eq(showtimes.status, "scheduled"), gt(showtimes.startsAt, new Date())))
    .limit(1);
  if (!showtime) throw new Error("No future scheduled showtime found. Run db:seed first.");
  const seatRows = await db
    .select({ id: seats.id, screenId: seats.screenId })
    .from(seats)
    .where(eq(seats.screenId, showtime.screenId))
    .limit(30);
  if (seatRows.length < 20) throw new Error("Not enough seats found for proof.");
  const [otherScreenSeat] = await db
    .select({ id: seats.id })
    .from(seats)
    .where(and(eq(seats.screenId, seatRows[0]!.screenId), eq(seats.id, seatRows[0]!.id)))
    .limit(1);
  void otherScreenSeat;
  const [foreignSeat] = await db
    .select({ id: seats.id, screenId: seats.screenId })
    .from(seats)
    .limit(200);
  // find a seat from a different screen
  const foreign = (await db.select({ id: seats.id, screenId: seats.screenId }).from(seats)).find((s) => s.screenId !== showtime.screenId);
  if (!foreign) throw new Error("No foreign-screen seat found.");
  void foreignSeat;

  const password = proofPassword("holds");
  const createdUserIds: string[] = [];

  async function makeUser(label: string) {
    const email = `proof+${label}+${randomUUID()}@example.com`.toLowerCase();
    const result = await authService.signup(email, password);
    createdUserIds.push(result.user.id);
    return result.user;
  }

  const store = createHoldStore({
    redis: {
      eval: createRedisAdapter(redis).eval,
      mget: (keys: string[]) => redis.mget(keys),
      pttl: (key: string) => redis.pttl(key),
    },
    ttlSeconds: Number(process.env.HOLD_TTL_SECONDS ?? 600),
    maxSeatsPerShowtime: Number(process.env.HOLD_MAX_SEATS_PER_SHOWTIME ?? 8),
  });

  const holdsService = createHoldsService({
    repository: createHoldsRepository(db, db),
    store,
    admission: { check: async () => ({ admitted: true }) },
  });

  const targetSeat = seatRows[0]!.id;
  const limitSeats = seatRows.slice(1, 10).map((s) => s.id);
  const ownerSeat = seatRows[10]!.id;
  const releaseSeat = seatRows[11]!.id;
  const ttlSeat = seatRows[12]!.id;
  const soldSeat = seatRows[13]!.id;
  const availHeldSeat = seatRows[14]!.id;
  const cleanupKeys: string[] = [];
  const cleanupBookingIds: string[] = [];

  try {
    // a) RACE: 50 users hold same seat
    const racers = await Promise.all(Array.from({ length: 50 }, (_, i) => makeUser(`race${i}`)));
    const raceResults = await Promise.all(
      racers.map(async (user) => {
        try {
          const res = await holdsService.createHold({ userId: user.id, showtimeId: showtime.id, seatId: targetSeat });
          return { ok: true as const, status: res.status, userId: user.id };
        } catch (error) {
          const e = error as { code?: string; status?: number };
          return { ok: false as const, code: e.code ?? "ERROR", status: e.status ?? 0, userId: user.id };
        }
      }),
    );
    const winners = raceResults.filter((r) => r.ok);
    const taken = raceResults.filter((r) => !r.ok && r.code === "SEAT_TAKEN");
    console.log(`a) RACE same seat: winners=${winners.length} taken=${taken.length} total=${raceResults.length}`);
    console.log(`   winner=${winners[0] ? short(winners[0].userId) : "none"}`);
    cleanupKeys.push(`hold:${showtime.id}:${targetSeat}`);

    // b) LIMIT RACE: one user 9 parallel holds for 9 different seats
    const limitUser = await makeUser("limit");
    const limitResults = await Promise.all(
      limitSeats.map(async (seatId) => {
        try {
          const res = await holdsService.createHold({ userId: limitUser.id, showtimeId: showtime.id, seatId });
          return { ok: true as const, status: res.status, seatId };
        } catch (error) {
          const e = error as { code?: string };
          return { ok: false as const, code: e.code ?? "ERROR", seatId };
        }
      }),
    );
    const limitOk = limitResults.filter((r) => r.ok).length;
    const limitBlocked = limitResults.filter((r) => !r.ok && r.code === "HOLD_LIMIT").length;
    console.log(`b) LIMIT RACE one user 9 seats: ok=${limitOk} hold_limit=${limitBlocked}`);
    for (const seatId of limitSeats) cleanupKeys.push(`hold:${showtime.id}:${seatId}`);
    cleanupKeys.push(`holds:user:${limitUser.id}:${showtime.id}`);

    // c) Re-hold by owner returns ALREADY_YOURS and TTL did NOT reset
    const owner = await makeUser("owner");
    const first = await holdsService.createHold({ userId: owner.id, showtimeId: showtime.id, seatId: ownerSeat });
    const ttlBefore = await redis.pttl(`hold:${showtime.id}:${ownerSeat}`);
    await new Promise((r) => setTimeout(r, 1100));
    const second = await holdsService.createHold({ userId: owner.id, showtimeId: showtime.id, seatId: ownerSeat });
    const ttlAfter = await redis.pttl(`hold:${showtime.id}:${ownerSeat}`);
    console.log(`c) REHOLD owner: firstStatus=${first.status} secondStatus=${second.status} ttlBeforeMs=${ttlBefore} ttlAfterMs=${ttlAfter} ttlReset=${ttlAfter > ttlBefore}`);
    cleanupKeys.push(`hold:${showtime.id}:${ownerSeat}`);
    cleanupKeys.push(`holds:user:${owner.id}:${showtime.id}`);

    // d) User B releasing user A's hold returns NOT_OWNER and key still exists
    const userA = await makeUser("usera");
    const userB = await makeUser("userb");
    await holdsService.createHold({ userId: userA.id, showtimeId: showtime.id, seatId: releaseSeat });
    let releaseCode = "";
    try {
      await holdsService.releaseHold({ userId: userB.id, showtimeId: showtime.id, seatId: releaseSeat });
    } catch (error) {
      releaseCode = (error as { code?: string }).code ?? "ERROR";
    }
    const keyStillExists = (await redis.exists(`hold:${showtime.id}:${releaseSeat}`)) === 1;
    console.log(`d) RELEASE other user: code=${releaseCode} keyStillExists=${keyStillExists}`);
    cleanupKeys.push(`hold:${showtime.id}:${releaseSeat}`);
    cleanupKeys.push(`holds:user:${userA.id}:${showtime.id}`);

    // e) TTL about 600 seconds
    const ttlUser = await makeUser("ttl");
    await holdsService.createHold({ userId: ttlUser.id, showtimeId: showtime.id, seatId: ttlSeat });
    const ttlMs = await redis.pttl(`hold:${showtime.id}:${ttlSeat}`);
    console.log(`e) TTL: pttlMs=${ttlMs} (about 600000ms)`);
    cleanupKeys.push(`hold:${showtime.id}:${ttlSeat}`);
    cleanupKeys.push(`holds:user:${ttlUser.id}:${showtime.id}`);

    // f) SAFETY NET: two bookings same (showtime, seat) -> unique violation
    const bookUser = await makeUser("book");
    const orderA = randomUUID();
    const orderB = randomUUID();
    await db.insert(bookings).values({ orderId: orderA, showtimeId: showtime.id, seatId: soldSeat, userId: bookUser.id });
    let dbCode: string | null = null;
    let dbConstraint: string | null = null;
    try {
      await db.insert(bookings).values({ orderId: orderB, showtimeId: showtime.id, seatId: soldSeat, userId: bookUser.id });
    } catch (error) {
      const safe = (await import("./safeDatabaseError.js")).safeDatabaseError(error);
      dbCode = safe.code;
      dbConstraint = safe.constraint;
    }
    console.log(`f) UNIQUE SAFETY NET: code=${dbCode} constraint=${dbConstraint}`);
    cleanupBookingIds.push(orderA);

    // g) Availability shows sold + held + myHolds
    const availUser = await makeUser("avail");
    await holdsService.createHold({ userId: availUser.id, showtimeId: showtime.id, seatId: availHeldSeat });
    const avail = await holdsService.getAvailability({ showtimeId: showtime.id, userId: availUser.id });
    console.log(`g) AVAILABILITY: soldCount=${avail.soldSeatIds.length} heldCount=${avail.heldSeatIds.length} myHolds=${avail.myHolds.length} pollAfterMs=${avail.pollAfterMs}`);
    console.log(`   includesSold=${avail.soldSeatIds.includes(soldSeat)} includesMyHold=${avail.myHolds.some((h) => h.seatId === availHeldSeat)}`);
    cleanupKeys.push(`hold:${showtime.id}:${availHeldSeat}`);
    cleanupKeys.push(`holds:user:${availUser.id}:${showtime.id}`);

    // h) Seat from different screen rejected
    let wrongScreenCode = "";
    try {
      await holdsService.createHold({ userId: availUser.id, showtimeId: showtime.id, seatId: foreign.id });
    } catch (error) {
      wrongScreenCode = (error as { code?: string }).code ?? "ERROR";
    }
    console.log(`h) WRONG SCREEN seat: code=${wrongScreenCode}`);

  } finally {
    // cleanup bookings
    for (const orderId of cleanupBookingIds) {
      await db.delete(bookings).where(eq(bookings.orderId, orderId));
    }
    // cleanup redis keys
    if (cleanupKeys.length > 0) {
      await redis.del(...cleanupKeys);
    }
    // cleanup users (cascades refresh tokens)
    for (const userId of createdUserIds) {
      await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
      await db.delete(users).where(eq(users.id, userId));
    }
    console.log(`cleanup: users=${createdUserIds.length} redisKeys=${cleanupKeys.length} bookings=${cleanupBookingIds.length}`);
  }
}

main()
  .catch((error: unknown) => {
    logDatabaseError("database_error", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool().catch(() => undefined);
    await closeRedis().catch(() => undefined);
  });
