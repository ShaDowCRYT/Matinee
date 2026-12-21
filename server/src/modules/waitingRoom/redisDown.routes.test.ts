import type { Server } from "node:http";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import type { AuthService } from "../auth/service.js";
import { createHoldsRouter } from "../holds/routes.js";
import { createHoldsService } from "../holds/service.js";
import { createHoldStore } from "../holds/store.js";
import { createRedisAdmissionChecker } from "./admission.js";
import { createWaitingRoomRouter } from "./routes.js";
import { createWaitingRoomService } from "./service.js";
import { createWaitingRoomStore } from "./store.js";

const SHOW_TIME_ID = "11111111-1111-4111-8111-111111111111";
const SCREEN_ID = "22222222-2222-4222-8222-222222222222";
const SEAT_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "55555555-5555-4555-8555-555555555555";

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

function brokenRedis() {
  const fail = async (): Promise<never> => {
    throw new Error("redis down");
  };
  return {
    eval: fail,
    zscore: fail,
    mget: fail,
    pttl: fail,
    keys: fail,
  };
}

function authService(): AuthService {
  return {
    async verifyAccessToken(token: string) {
      return token === "valid" ? USER_ID : undefined;
    },
    async loadUserById(id: string) {
      return id === USER_ID ? { id: USER_ID, email: "user@example.com", role: "customer" as const } : undefined;
    },
  } as unknown as AuthService;
}

function makeApp(): Express {
  const redis = brokenRedis();
  const waitingRoomStore = createWaitingRoomStore({
    redis: redis as never,
    activeLimit: 2,
    admitPerSecond: 1,
    admissionSeconds: 600,
  });
  const waitingRoomService = createWaitingRoomService({
    repository: {
      async findShowtime() {
        return {
          id: SHOW_TIME_ID,
          status: "scheduled" as const,
          startsAt: new Date("2099-01-01T10:00:00Z"),
        };
      },
    } as never,
    store: waitingRoomStore,
    admitPerSecond: 1,
  });
  const holdStore = createHoldStore({
    redis: redis as never,
    ttlSeconds: 600,
    maxSeatsPerShowtime: 8,
  });
  const holdsService = createHoldsService({
    repository: {
      async findShowtime() {
        return {
          id: SHOW_TIME_ID,
          screenId: SCREEN_ID,
          status: "scheduled" as const,
          startsAt: new Date("2099-01-01T10:00:00Z"),
        };
      },
      async findSeat() {
        return { id: SEAT_ID, screenId: SCREEN_ID };
      },
      async isSeatSold() {
        return false;
      },
    } as never,
    store: holdStore,
    admission: createRedisAdmissionChecker(waitingRoomStore),
  });

  return createApp({
    checkDatabase: async () => undefined,
    checkRedis: async () => true,
    trustProxyHops: 0,
    holdsRouter: createHoldsRouter(holdsService, authService()),
    waitingRoomRouter: createWaitingRoomRouter(waitingRoomService, authService()),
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

describe("route behavior when Redis is down", () => {
  it("returns 503 HOLDS_UNAVAILABLE and never 201 for POST holds", async () => {
    const baseUrl = await start(makeApp());
    const response = await fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/holds`, {
      method: "POST",
      headers: { authorization: "Bearer valid", "content-type": "application/json" },
      body: JSON.stringify({ seatId: SEAT_ID }),
    });

    expect(response.status).toBe(503);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe("HOLDS_UNAVAILABLE");
  });

  it("returns 503 WAITING_ROOM_UNAVAILABLE for enter, status and leave", async () => {
    const baseUrl = await start(makeApp());
    const requests = [
      fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/enter`, {
        method: "POST",
        headers: { authorization: "Bearer valid" },
      }),
      fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/status`, {
        headers: { authorization: "Bearer valid" },
      }),
      fetch(`${baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/leave`, {
        method: "POST",
        headers: { authorization: "Bearer valid" },
      }),
    ];

    for (const response of await Promise.all(requests)) {
      expect(response.status).toBe(503);
      const body = (await response.json()) as { code?: string };
      expect(body.code).toBe("WAITING_ROOM_UNAVAILABLE");
    }
  });
});
