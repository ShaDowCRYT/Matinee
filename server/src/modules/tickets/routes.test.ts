import express, { type Express } from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";

import { createTicketSigner } from "../../lib/tickets.js";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/types.js";
import { createTicketsRouter } from "./routes.js";
import type { TicketsService } from "./service.js";

const secret = "test-ticket-secret-12345678901234567890";
const expiresAt = new Date("2099-01-03T10:00:00.000Z");
const userId = "11111111-1111-4111-8111-111111111111";
const orderId = "22222222-2222-4222-8222-222222222222";
const showtimeId = "44444444-4444-4444-8444-444444444444";

async function withServer(app: Express) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

function makeApp(options: { role?: AuthUser["role"] } = {}) {
  const user: AuthUser = { id: userId, email: "user@example.com", role: options.role ?? "customer" };
  const authService: AuthService = {
    signup: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    verifyAccessToken: vi.fn(async () => userId),
    loadUserById: vi.fn(async () => user),
  };
  const service: TicketsService = {
    listForUser: vi.fn(async () => ({
      tickets: [
        {
          orderId,
          status: "paid" as const,
          film: "Test Film",
          posterUrl: null,
          cinema: "Test Cinema",
          screen: "Screen 1",
          startsAt: "2099-01-02T10:00:00.000Z",
          seats: [{ id: "33333333-3333-4333-8333-333333333333", rowLabel: "A", seatNumber: 1 }],
          ticketToken: "signed-token",
        },
      ],
      nextCursor: null,
    })),
    verifyTicket: vi.fn(async () => ({
      valid: true,
      reason: null,
      film: "Test Film",
      startsAt: "2099-01-02T10:00:00.000Z",
      cinema: "Test Cinema",
      screen: "Screen 1",
      seats: [{ id: "33333333-3333-4333-8333-333333333333", rowLabel: "A", seatNumber: 1 }],
    })),
  };
  const app = express();
  app.use(express.json());
  app.use(createTicketsRouter(service, authService));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const err = error as { status?: number; message?: string; code?: string };
    res.status(err.status ?? 500).json({ error: err.message ?? "error", code: err.code ?? "ERROR" });
  });
  return { app, service };
}

describe("tickets routes", () => {
  it("requires auth for my tickets", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/me/tickets?when=upcoming`);
      expect(response.status).toBe(401);
      expect(service.listForUser).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });

  it("validates the when query", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/me/tickets`, {
        headers: { authorization: "Bearer token" },
      });
      expect(response.status).toBe(400);
      expect(service.listForUser).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });

  it("returns only the authenticated user's tickets", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/me/tickets?when=upcoming`, {
        headers: { authorization: "Bearer token" },
      });
      const body = (await response.json()) as {
        tickets: Array<{ orderId: string }>;
        nextCursor: string | null;
      };
      expect(response.status).toBe(200);
      expect(service.listForUser).toHaveBeenCalledWith({ userId, when: "upcoming" });
      expect(body.tickets[0]?.orderId).toBe(orderId);
      expect(body.nextCursor).toBeNull();
    } finally {
      await server.close();
    }
  });

  it("forbids non-admins from verifying tickets", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/admin/tickets/verify`, {
        method: "POST",
        headers: { authorization: "Bearer token", "content-type": "application/json" },
        body: JSON.stringify({ token: "valid-token" }),
      });
      expect(response.status).toBe(403);
      expect(service.verifyTicket).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });

  it("lets an admin verify a ticket", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt,
    });
    const { app, service } = makeApp({ role: "admin" });
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/admin/tickets/verify`, {
        method: "POST",
        headers: { authorization: "Bearer token", "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await response.json()) as { valid: boolean; reason: string | null };
      expect(response.status).toBe(200);
      expect(service.verifyTicket).toHaveBeenCalledWith({
        token,
        requestId: undefined,
      });
      expect(body.valid).toBe(true);
      expect(body.reason).toBeNull();
    } finally {
      await server.close();
    }
  });

  it("rejects an invalid verification body before calling the service", async () => {
    const { app, service } = makeApp({ role: "admin" });
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/admin/tickets/verify`, {
        method: "POST",
        headers: { authorization: "Bearer token", "content-type": "application/json" },
        body: JSON.stringify({ token: 123 }),
      });
      expect(response.status).toBe(400);
      expect(service.verifyTicket).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });
});
