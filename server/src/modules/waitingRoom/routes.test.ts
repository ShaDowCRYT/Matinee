import type { Server } from "node:http";

import type { Express } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../app.js";
import type { AuthService } from "../auth/service.js";
import { createWaitingRoomRouter } from "./routes.js";
import type { WaitingRoomService } from "./service.js";

const SHOW_TIME_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "55555555-5555-4555-8555-555555555555";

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

function waitingRoomService(): WaitingRoomService {
  return {
    enter: vi.fn(async () => ({ status: "admitted" as const, admittedUntil: "2099-01-01T10:00:00.000Z" })),
    status: vi.fn(async () => ({ status: "not_in_queue" as const })),
    leave: vi.fn(async () => undefined),
  } as unknown as WaitingRoomService;
}

function appWith(service: WaitingRoomService): Express {
  return createApp({
    checkDatabase: async () => undefined,
    checkRedis: async () => true,
    trustProxyHops: 0,
    waitingRoomRouter: createWaitingRoomRouter(service, authService()),
  });
}

function startServer(app: Express): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("Expected the server to bind to a TCP port"));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

describe("waiting room routes", () => {
  let server: Server | undefined;

  afterEach(async () => {
    const running = server;
    server = undefined;
    if (running === undefined) return;
    await new Promise<void>((resolve, reject) => {
      running.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("rejects unauthenticated requests", async () => {
    const started = await startServer(appWith(waitingRoomService()));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/status`);

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects an invalid showtime id", async () => {
    const started = await startServer(appWith(waitingRoomService()));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/showtimes/not-a-uuid/waiting-room/status`, {
      headers: { authorization: "Bearer valid" },
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("returns the waiting-room view for an authenticated user", async () => {
    const started = await startServer(appWith(waitingRoomService()));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/enter`, {
      method: "POST",
      headers: { authorization: "Bearer valid" },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "admitted",
      admittedUntil: "2099-01-01T10:00:00.000Z",
    });
  });

  it("returns 204 when the authenticated user leaves", async () => {
    const started = await startServer(appWith(waitingRoomService()));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/showtimes/${SHOW_TIME_ID}/waiting-room/leave`, {
      method: "POST",
      headers: { authorization: "Bearer valid" },
    });

    expect(response.status).toBe(204);
  });
});
