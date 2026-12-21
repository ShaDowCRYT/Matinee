import type { Server } from "node:http";

import type { Express, RequestHandler } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import type { AuthService } from "../modules/auth/service.js";
import { createHoldsRouter } from "../modules/holds/routes.js";
import { createMoviesRouter } from "../modules/movies/routes.js";
import { createOrdersRouter } from "../modules/orders/routes.js";
import { createWaitingRoomRouter } from "../modules/waitingRoom/routes.js";
import {
  createFixedWindowRateLimiter,
  hashRateLimitValue,
  rateLimitResponse,
  type RedisLike,
} from "./rateLimit.js";

const SHOW_TIME_ID = "11111111-1111-4111-8111-111111111111";
const SEAT_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "55555555-5555-4555-8555-555555555555";
const WINDOW_SECONDS = 60;

const servers: Server[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server === undefined) continue;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

function fakeRedis(): RedisLike {
  const counts = new Map<string, number>();
  return {
    async eval(_script: string, keys: readonly string[]) {
      const key = String(keys[0]);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return [count, (WINDOW_SECONDS - 1) * 1000];
    },
  };
}

function makeCheck(limit: number) {
  return createFixedWindowRateLimiter({
    redis: fakeRedis(),
    windowSeconds: WINDOW_SECONDS,
    limit,
    name: "route-proof",
  });
}

type RateCheck = ReturnType<typeof makeCheck>;

function ipLimiter(check: RateCheck, order: string[]): RequestHandler {
  return async (req, res, next) => {
    order.push("ip");
    try {
      const result = await check(`ip:${hashRateLimitValue(req.ip ?? "test-ip")}`);
      if (result.blocked) {
        rateLimitResponse(res, result.retryAfterSeconds ?? WINDOW_SECONDS);
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

function userLimiter(check: RateCheck, order: string[]): RequestHandler {
  return async (req, res, next) => {
    order.push("user");
    const userId = req.user?.id;
    if (userId === undefined) {
      next();
      return;
    }
    try {
      const result = await check(`user:${hashRateLimitValue(userId)}`);
      if (result.blocked) {
        rateLimitResponse(res, result.retryAfterSeconds ?? WINDOW_SECONDS);
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

function authService(order: string[]): AuthService {
  return {
    async verifyAccessToken(token: string) {
      order.push("auth");
      return token === "valid" ? USER_ID : undefined;
    },
    async loadUserById(id: string) {
      return id === USER_ID ? { id: USER_ID, email: "user@example.com", role: "customer" as const } : undefined;
    },
  } as unknown as AuthService;
}

function makeApp(ipLimit: number, userLimit: number, order: string[]): Express {
  const ip = ipLimiter(makeCheck(ipLimit), order);
  const user = userLimiter(makeCheck(userLimit), order);
  const auth = authService(order);
  const holdsService = {
    async createHold() { return { status: 201, body: { seatId: SEAT_ID, expiresAt: "2099-01-01T10:10:00.000Z" } }; },
    async releaseHold() {},
    async getAvailability() { return { showtimeId: SHOW_TIME_ID, pollAfterMs: 3000 }; },
  };
  const ordersService = {
    async checkout() { return { orderId: "order-1" }; },
    async getOrder() { return { orderId: "order-1" }; },
    async cancelOrder() { return { orderId: "order-1" }; },
  };
  const waitingRoomService = {
    async enter() { return { status: "admitted" as const, admittedUntil: "2099-01-01T10:00:00.000Z" }; },
    async status() { return { status: "not_in_queue" as const }; },
    async leave() {},
  };
  const moviesService = {
    async search() { return { data: { page: 1, totalPages: 1, results: [] }, stale: false }; },
  };

  return createApp({
    checkDatabase: async () => undefined,
    checkRedis: async () => true,
    trustProxyHops: 0,
    routeRateLimit: ip,
    moviesRouter: createMoviesRouter(moviesService as never),
    holdsRouter: createHoldsRouter(holdsService as never, auth, {
      holdUserLimit: user,
      releaseUserLimit: user,
    }),
    waitingRoomRouter: createWaitingRoomRouter(waitingRoomService as never, auth, {
      enterUserLimit: user,
    }),
    ordersRouter: createOrdersRouter(ordersService as never, auth, {
      checkoutUserLimit: user,
    }),
  });
}

async function start(app: Express): Promise<string> {
  const server = await new Promise<Server>((resolve, reject) => {
    const started = app.listen(0, "127.0.0.1", () => resolve(started));
    started.on("error", reject);
  });
  servers.push(server);
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected a TCP port");
  }
  return `http://127.0.0.1:${address.port}`;
}

const authHeaders = { authorization: "Bearer valid", "content-type": "application/json" };

const ipRoutes = [
  {
    name: "POST /showtimes/:id/holds",
    request: (baseUrl: string) => fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/holds`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ seatId: SEAT_ID }),
    }),
  },
  {
    name: "DELETE /showtimes/:id/holds/:seatId",
    request: (baseUrl: string) => fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/holds/${SEAT_ID}`, {
      method: "DELETE",
      headers: authHeaders,
    }),
  },
  {
    name: "POST /orders/checkout",
    request: (baseUrl: string) => fetch(`${baseUrl}/orders/checkout`, {
      method: "POST",
      headers: { ...authHeaders, "idempotency-key": "route-limit-proof-1" },
      body: JSON.stringify({ showtimeId: SHOW_TIME_ID, seatIds: [SEAT_ID] }),
    }),
  },
  {
    name: "GET /movies/search",
    request: (baseUrl: string) => fetch(`${baseUrl}/movies/search?q=test`),
  },
  {
    name: "POST /showtimes/:id/waiting-room/enter",
    request: (baseUrl: string) => fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/enter`, {
      method: "POST",
      headers: authHeaders,
    }),
  },
];

const userRoutes = ipRoutes.filter((route) => route.name !== "GET /movies/search");

async function expectRateLimited(response: Response): Promise<void> {
  expect(response.status).toBe(429);
  const body = (await response.json()) as { error?: { code?: string } };
  expect(body.error?.code).toBe("RATE_LIMITED");
  const retryAfter = Number(response.headers.get("retry-after"));
  expect(retryAfter).toBeGreaterThanOrEqual(1);
  expect(retryAfter).toBeLessThanOrEqual(WINDOW_SECONDS);
}

describe("route rate limits", () => {
  for (const route of ipRoutes) {
    it(`returns 429 with Retry-After when the per-IP limit is exceeded on ${route.name}`, async () => {
      const baseUrl = await start(makeApp(1, 100, []));
      await route.request(baseUrl);
      const blocked = await route.request(baseUrl);
      await expectRateLimited(blocked);
    });
  }

  for (const route of userRoutes) {
    it(`returns 429 with Retry-After when the per-user limit is exceeded on ${route.name}`, async () => {
      const baseUrl = await start(makeApp(100, 1, []));
      await route.request(baseUrl);
      const blocked = await route.request(baseUrl);
      await expectRateLimited(blocked);
    });
  }

  it("runs the per-IP limiter before auth on an unauthenticated request", async () => {
    const order: string[] = [];
    const baseUrl = await start(makeApp(1, 100, order));
    const first = await fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/holds`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seatId: SEAT_ID }),
    });
    const second = await fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/holds`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seatId: SEAT_ID }),
    });

    expect(first.status).toBe(401);
    await expectRateLimited(second);
    expect(order).toEqual(["ip", "ip"]);
  });

  for (const route of ipRoutes) {
    const expected = route.name === "GET /movies/search" ? ["ip"] : ["ip", "auth", "user"];
    it(`runs IP before auth and user after auth on ${route.name}`, async () => {
      const order: string[] = [];
      const baseUrl = await start(makeApp(100, 100, order));
      await route.request(baseUrl);
      expect(order).toEqual(expected);
    });
  }
});
