import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { closeRedis, createRedisAdapter, getRedis } from "../src/lib/redis.js";
import { HttpError } from "../src/lib/errors.js";
import { createRedisFixedWindowLimiter } from "../src/middleware/rateLimit.js";
import { createRedisAdmissionChecker } from "../src/modules/waitingRoom/admission.js";
import { createWaitingRoomStore } from "../src/modules/waitingRoom/store.js";
import { createWaitingRoomService } from "../src/modules/waitingRoom/service.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
process.env.REDIS_URL = "redis://127.0.0.1:6390";
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function short(id: string): string {
  return id.slice(0, 8);
}

function localRedisUrl(): string {
  const value = process.env.REDIS_URL ?? "redis://127.0.0.1:6390";
  const url = new URL(value);
  if (url.hostname !== "127.0.0.1" || url.port !== "6390") {
    throw new Error("waiting-room:check only runs against local Redis on port 6390");
  }
  return value;
}

async function main(): Promise<void> {
  const activeLimit = Number(process.env.WAITING_ROOM_ACTIVE_LIMIT ?? 2);
  const admitPerSecond = Number(process.env.WAITING_ROOM_ADMIT_PER_SECOND ?? 1);
  const admissionSeconds = Number(process.env.WAITING_ROOM_ADMISSION_SECONDS ?? 600);
  if (activeLimit !== 2 || admitPerSecond !== 1 || admissionSeconds !== 600) {
    throw new Error("waiting-room:check requires activeLimit=2, admitPerSecond=1 and admissionSeconds=600");
  }

  const redis = getRedis(localRedisUrl());
  await redis.ping();

  const showtimeId = randomUUID();
  const users = Array.from({ length: 4 }, () => randomUUID());
  const activeKey = `wr:active:${showtimeId}`;
  const queueKey = `wr:queue:${showtimeId}`;
  const lastKey = `wr:admit:last:${showtimeId}`;
  const rateKey = `proof:rate:${showtimeId}`;
  const keys = [activeKey, queueKey, lastKey, rateKey];
  let clockMs = Date.now();

  const store = createWaitingRoomStore({
    redis: {
      eval: createRedisAdapter(redis).eval,
      zscore: (key, member) => redis.zscore(key, member),
    },
    activeLimit,
    admitPerSecond,
    admissionSeconds,
    now: () => clockMs,
  });
  const service = createWaitingRoomService({
    repository: {
      async findShowtime() {
        return { id: showtimeId, status: "scheduled" as const, startsAt: new Date(clockMs + 86_400_000) };
      },
    },
    store,
    admitPerSecond,
  });
  const checker = createRedisAdmissionChecker(store);

  try {
    log(`showtime=${short(showtimeId)} activeLimit=2 admitPerSecond=1 admissionSeconds=600`);

    const first = await service.enter({ userId: users[0]!, showtimeId });
    clockMs += 1;
    const second = await service.enter({ userId: users[1]!, showtimeId });
    clockMs += 1;
    const third = await service.enter({ userId: users[2]!, showtimeId });
    clockMs += 1;
    const fourth = await service.enter({ userId: users[3]!, showtimeId });
    log(`a) ENTER: first=${first.status} second=${second.status} third=${third.status} fourth=${fourth.status}`);
    if (third.status === "queued") {
      log(`   thirdUser=${short(users[2]!)} position=${third.position} estimatedWaitSeconds=${third.estimatedWaitSeconds} pollAfterSeconds=${third.pollAfterSeconds}`);
    }

    await service.leave({ userId: users[0]!, showtimeId });
    const beforeRateWait = await service.status({ userId: users[2]!, showtimeId });
    clockMs += 1_000;
    const afterRateWait = await service.status({ userId: users[2]!, showtimeId });
    const afterSecondPoll = await service.status({ userId: users[3]!, showtimeId });
    clockMs += 1_000;
    const finalPoll = await service.status({ userId: users[3]!, showtimeId });
    log(`b) ADMIT RATE: beforeWait=${beforeRateWait.status} after1s=${afterRateWait.status} sameSecond=${afterSecondPoll.status} after2s=${finalPoll.status}`);

    const activeTtl = await redis.ttl(activeKey);
    const queueTtl = await redis.ttl(queueKey);
    const lastTtl = await redis.ttl(lastKey);
    log(`c) TTL: active=${activeTtl}s queue=${queueTtl}s last=${lastTtl}s`);

    const scoreBefore = await redis.zscore(activeKey, users[2]!);
    clockMs += 30_000;
    await checker.refresh?.(users[2]!, showtimeId);
    const scoreAfter = await redis.zscore(activeKey, users[2]!);
    const unknownId = randomUUID();
    await checker.refresh?.(unknownId, showtimeId);
    const unknownScore = await redis.zscore(activeKey, unknownId);
    log(`d) REFRESH: extended=${Number(scoreAfter ?? 0) > Number(scoreBefore ?? 0)} createdForNonOwner=${unknownScore !== null}`);

    const admitted = await checker.check(users[2]!, showtimeId);
    const notAdmitted = await checker.check(unknownId, showtimeId);
    log(`e) ADMISSION CHECK: owner=${admitted.admitted} nonOwner=${notAdmitted.admitted}`);

    const limiter = createRedisFixedWindowLimiter(createRedisAdapter(redis));
    await limiter.consume(rateKey, 2, 60);
    await limiter.consume(rateKey, 2, 60);
    let rateStatus = "allowed";
    let rateCode = "none";
    let retryAfter = "none";
    try {
      await limiter.consume(rateKey, 2, 60);
    } catch (error) {
      if (error instanceof HttpError) {
        rateStatus = String(error.status);
        rateCode = error.code;
        retryAfter = error.headers["Retry-After"] ?? "none";
      } else {
        throw error;
      }
    }
    log(`f) RATE LIMIT: firstTwo=allowed third=${rateStatus}/${rateCode} Retry-After=${retryAfter}`);

    const brokenLimiter = createRedisFixedWindowLimiter({
      eval: async () => {
        throw new Error("redis down");
      },
    });
    let failClosed = "allowed";
    try {
      await brokenLimiter.consume(`${rateKey}:down`, 1, 60);
    } catch (error) {
      if (error instanceof HttpError) {
        failClosed = `${error.status}/${error.code}`;
      } else {
        throw error;
      }
    }
    log(`g) REDIS DOWN: rateLimit=${failClosed}`);
  } finally {
    await redis.del(...keys);
    log(`cleanup: redisKeys=${keys.length}`);
  }
}

main()
  .catch((error: unknown) => {
    log(`proof failed: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeRedis().catch(() => undefined);
  });
