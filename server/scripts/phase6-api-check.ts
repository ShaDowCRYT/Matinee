import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { and, eq, gt, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import dotenv from "dotenv";
import { Pool } from "pg";

import { bookings, seats, showtimes, users } from "../src/db/schema.js";
import { closeRedis, getRedis } from "../src/lib/redis.js";
import { hashRateLimitValue } from "../src/middleware/rateLimit.js";
import { proofPassword } from "./proofPassword.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const baseUrl = "http://127.0.0.1:3100";
process.env.REDIS_URL = "redis://127.0.0.1:6390";
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

type ProofUser = { id: string; token: string; label: string };

type ApiResponse = {
  status: number;
  retryAfter: string | null;
  json: Record<string, unknown> | undefined;
};

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function short(value: string): string {
  return value.slice(0, 8);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function expect(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function localDatabaseUrl(value: string | undefined): string {
  if (value === undefined) {
    throw new Error("DATABASE_URL is required for phase6-api-check");
  }
  const url = new URL(value);
  const isLocalHost = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (!isLocalHost || url.port !== "5440") {
    throw new Error("phase6-api-check only runs against local Postgres on port 5440");
  }
  return value;
}

function localRedisUrl(value: string | undefined): string {
  if (value === undefined) {
    throw new Error("REDIS_URL is required for phase6-api-check");
  }
  const url = new URL(value);
  if (url.hostname !== "127.0.0.1" || url.port !== "6390") {
    throw new Error("phase6-api-check only runs against local Redis on port 6390");
  }
  return value;
}

function codeOf(response: ApiResponse): string {
  const value = response.json?.error;
  if (value !== null && typeof value === "object" && "code" in value && typeof value.code === "string") {
    return value.code;
  }
  if (typeof response.json?.code === "string") {
    return response.json.code;
  }
  return "none";
}

function statusOf(response: ApiResponse): string {
  return typeof response.json?.status === "string" ? response.json.status : "none";
}

function positionOf(response: ApiResponse): string {
  const value = response.json?.position;
  return typeof value === "number" ? String(value) : "none";
}

async function api(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.token !== undefined) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let json: Record<string, unknown> | undefined;
  if (text.length > 0) {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      json = parsed as Record<string, unknown>;
    }
  }
  return {
    status: response.status,
    retryAfter: response.headers.get("retry-after"),
    json,
  };
}

async function signup(label: string): Promise<ProofUser> {
  const email = `phase6-${label}-${randomUUID().slice(0, 8)}@example.com`;
  const response = await api("/auth/signup", {
    method: "POST",
    body: { email, password: proofPassword("phase6") },
  });
  expect(response.status === 201, `signup ${label} failed: ${response.status}/${codeOf(response)}`);
  const user = response.json?.user;
  const token = response.json?.accessToken;
  expect(user !== null && typeof user === "object", `signup ${label} returned no user`);
  expect(typeof token === "string", `signup ${label} returned no access token`);
  const id = (user as Record<string, unknown>).id;
  expect(typeof id === "string", `signup ${label} returned no user id`);
  return { id: id as string, token: token as string, label };
}

async function main(): Promise<void> {
  const databaseUrl = localDatabaseUrl(process.env.DATABASE_URL);
  const redisUrl = localRedisUrl(process.env.REDIS_URL);
  const redis = getRedis(redisUrl);
  await redis.ping();
  const pool = new Pool({ connectionString: databaseUrl, max: 3 });
  const db = drizzle(pool);

  const [showtime] = await db
    .select({ id: showtimes.id, screenId: showtimes.screenId, startsAt: showtimes.startsAt })
    .from(showtimes)
    .where(and(eq(showtimes.status, "scheduled"), gt(showtimes.startsAt, new Date())))
    .orderBy(showtimes.startsAt)
    .limit(1);
  expect(showtime !== undefined, "no future scheduled showtime found");
  if (showtime === undefined) return;

  let proofUsers: ProofUser[] = [];
  const freeSeatIds: string[] = [];
  try {
    proofUsers = [await signup("A"), await signup("B"), await signup("C")];
    const [a, b, c] = proofUsers as [ProofUser, ProofUser, ProofUser];
    const showtimeRoute = `/showtimes/${showtime.id}`;
    const waitingRoomRoute = `${showtimeRoute}/waiting-room`;
    const holdRoute = `${showtimeRoute}/holds`;
    const bookedRows = await db
      .select({ seatId: bookings.seatId })
      .from(bookings)
      .where(eq(bookings.showtimeId, showtime.id));
    const bookedSeatIds = new Set(bookedRows.map((row) => row.seatId));
    const candidateSeats = await db
      .select({ id: seats.id })
      .from(seats)
      .where(eq(seats.screenId, showtime.screenId))
      .orderBy(seats.gridRow, seats.gridCol)
      .limit(50);
    for (const seat of candidateSeats) {
      if (bookedSeatIds.has(seat.id)) continue;
      const heldBy = await redis.get(`hold:${showtime.id}:${seat.id}`);
      if (heldBy === null) {
        freeSeatIds.push(seat.id);
      }
      if (freeSeatIds.length === 2) break;
    }
    expect(freeSeatIds.length === 2, "not enough free seats for the proof");
    const [seatC, seatB] = freeSeatIds as [string, string];

    log(`showtime=${short(showtime.id)} A=${short(a.id)} B=${short(b.id)} C=${short(c.id)}`);
    log(`settings: activeLimit=2 admitPerSecond=1 admissionSeconds=600`);

    const enterA = await api(`${waitingRoomRoute}/enter`, { method: "POST", token: a.token });
    const enterB = await api(`${waitingRoomRoute}/enter`, { method: "POST", token: b.token });
    const enterC = await api(`${waitingRoomRoute}/enter`, { method: "POST", token: c.token });
    log(
      `a) ENTER: A=${enterA.status}/${statusOf(enterA)} B=${enterB.status}/${statusOf(enterB)} C=${enterC.status}/${statusOf(enterC)} position=${positionOf(enterC)}`,
    );
    expect(enterA.status === 200 && statusOf(enterA) === "admitted", "A should be admitted");
    expect(enterB.status === 200 && statusOf(enterB) === "admitted", "B should be admitted");
    expect(enterC.status === 200 && statusOf(enterC) === "queued", "C should be queued");

    const queuedHold = await api(holdRoute, {
      method: "POST",
      token: c.token,
      body: { seatId: seatC },
    });
    log(`b) QUEUED HOLD: C=${queuedHold.status}/${codeOf(queuedHold)}`);
    expect(queuedHold.status === 403 && codeOf(queuedHold) === "NOT_ADMITTED", "queued hold should be 403");

    const leaveA = await api(`${waitingRoomRoute}/leave`, { method: "POST", token: a.token });
    let cStatus = await api(`${waitingRoomRoute}/status`, { token: c.token });
    let waitedMs = 0;
    while (statusOf(cStatus) !== "admitted" && waitedMs < 2_000) {
      await sleep(200);
      waitedMs += 200;
      cStatus = await api(`${waitingRoomRoute}/status`, { token: c.token });
    }
    log(
      `c) ADMIT RATE: A_LEAVE=${leaveA.status} C_AFTER_${waitedMs}MS=${cStatus.status}/${statusOf(cStatus)}`,
    );
    expect(leaveA.status === 204, "A leave should be 204");
    expect(statusOf(cStatus) === "admitted", "C should be admitted within 1 to 2 seconds");

    const cHold = await api(holdRoute, {
      method: "POST",
      token: c.token,
      body: { seatId: seatC },
    });
    const cRelease = await api(`${holdRoute}/${seatC}`, { method: "DELETE", token: c.token });
    log(`d) HOLD/RELEASE: HOLD=${cHold.status}/${codeOf(cHold)} RELEASE=${cRelease.status}`);
    expect(cHold.status === 201, "admitted C hold should be 201");
    expect(cRelease.status === 204, "C release should be 204");

    const cReenter = await api(`${waitingRoomRoute}/enter`, { method: "POST", token: c.token });
    log(`e) REENTER: C=${cReenter.status}/${statusOf(cReenter)}`);
    expect(cReenter.status === 200 && statusOf(cReenter) === "admitted", "C should stay admitted");

    let lastHold: ApiResponse | undefined;
    for (let attempt = 1; attempt <= 31; attempt += 1) {
      lastHold = await api(holdRoute, {
        method: "POST",
        token: b.token,
        body: { seatId: seatB },
      });
    }
    expect(lastHold !== undefined, "hold attempts did not run");
    const last = lastHold as ApiResponse;
    const retryAfter = Number(last.retryAfter ?? "0");
    log(
      `f) HOLD RATE: attempts=31 last=${last.status}/${codeOf(last)} Retry-After=${last.retryAfter ?? "none"}`,
    );
    expect(last.status === 429 && codeOf(last) === "RATE_LIMITED", "31st hold should be 429");
    expect(retryAfter >= 1 && retryAfter <= 60, "Retry-After should be between 1 and 60");
  } finally {
    const holdKeys = freeSeatIds.flatMap((seatId) => [
      `hold:${showtime.id}:${seatId}`,
      ...proofUsers.map((user) => `holds:user:${user.id}:${showtime.id}`),
    ]);
    const waitRoomKeys = [
      `wr:active:${showtime.id}`,
      `wr:queue:${showtime.id}`,
      `wr:admit:last:${showtime.id}`,
    ];
    const rateKeys = await redis.keys("ratelimit:hold:*");
    const signupKeys = await redis.keys("rl:signup:ip:*");
    const keys = [...new Set([...holdKeys, ...waitRoomKeys, ...rateKeys, ...signupKeys])];
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    if (proofUsers.length > 0) {
      await db.delete(users).where(inArray(users.id, proofUsers.map((user) => user.id)));
    }
    log(`cleanup: redisKeys=${keys.length} users=${proofUsers.length}`);
    await pool.end();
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
