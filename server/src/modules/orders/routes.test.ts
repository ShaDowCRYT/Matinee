import express, { type Express } from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";

import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/types.js";
import { createOrdersRouter } from "./routes.js";
import type { OrdersService } from "./service.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SHOWTIME_ID = "22222222-2222-4222-8222-222222222222";
const SEAT_ID = "33333333-3333-4333-8333-333333333333";
const ORDER_ID = "44444444-4444-4444-8444-444444444444";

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

function makeApp(serviceOverrides: Partial<OrdersService> = {}) {
  const user: AuthUser = { id: USER_ID, email: "user@example.com", role: "customer" };
  const authService: AuthService = {
    signup: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    verifyAccessToken: vi.fn(async () => USER_ID),
    loadUserById: vi.fn(async () => user),
  };
  const service: OrdersService = {
    checkout: vi.fn(async () => ({
      orderId: ORDER_ID,
      status: "pending_payment" as const,
      checkoutUrl: "https://checkout.test/matinee",
      subtotalCents: 1000,
      serviceFeeCents: 80,
      totalCents: 1080,
      currency: "USD",
      holdExpiresAt: "2026-12-20T10:10:00.000Z",
    })),
    getOrder: vi.fn(async () => ({
      orderId: ORDER_ID,
      showtimeId: SHOWTIME_ID,
      status: "pending_payment" as const,
      subtotalCents: 1000,
      serviceFeeCents: 80,
      totalCents: 1080,
      currency: "USD",
      providerTxId: null,
      holdExpiresAt: "2026-12-20T10:10:00.000Z",
      seats: [{ id: SEAT_ID, rowLabel: "A", seatNumber: 1 }],
      showtime: {
        id: SHOWTIME_ID,
        screenId: "55555555-5555-4555-8555-555555555555",
        startsAt: "2026-12-21T10:00:00.000Z",
        status: "scheduled" as const,
      },
    })),
    cancelOrder: vi.fn(async () => {
      throw new Error("unused");
    }),
    ...serviceOverrides,
  };

  const app = express();
  app.use(express.json());
  app.use(createOrdersRouter(service, authService));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const err = error as { status?: number; message?: string; code?: string };
    res.status(err.status ?? 500).json({ error: err.message ?? "error", code: err.code ?? "ERROR" });
  });
  return { app, service };
}

describe("orders routes", () => {
  it("returns 400 without an idempotency key", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/orders/checkout`, {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_ID] }),
      });
      expect(response.status).toBe(400);
      expect(((await response.json()) as { code: string }).code).toBe("IDEMPOTENCY_KEY_REQUIRED");
      expect(service.checkout).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });

  it("rejects 9 seats with 400", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/orders/checkout`, {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "content-type": "application/json",
          "idempotency-key": "checkout-key-1",
        },
        body: JSON.stringify({
          showtimeId: SHOWTIME_ID,
          seatIds: [
            "33333333-3333-4333-8333-333333333301",
            "33333333-3333-4333-8333-333333333302",
            "33333333-3333-4333-8333-333333333303",
            "33333333-3333-4333-8333-333333333304",
            "33333333-3333-4333-8333-333333333305",
            "33333333-3333-4333-8333-333333333306",
            "33333333-3333-4333-8333-333333333307",
            "33333333-3333-4333-8333-333333333308",
            "33333333-3333-4333-8333-333333333309",
          ],
        }),
      });
      expect(response.status).toBe(400);
      expect(((await response.json()) as { code: string }).code).toBe("INVALID_REQUEST");
      expect(service.checkout).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });

  it("returns 404 for another user's order", async () => {
    const { app } = makeApp({
      getOrder: vi.fn(async () => {
        throw Object.assign(new Error("Order not found"), {
          status: 404,
          code: "ORDER_NOT_FOUND",
        });
      }),
    });
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/orders/${ORDER_ID}`, {
        headers: { authorization: "Bearer token" },
      });
      expect(response.status).toBe(404);
      expect(((await response.json()) as { code: string }).code).toBe("ORDER_NOT_FOUND");
    } finally {
      await server.close();
    }
  });

  it("keeps the return URL separate from an order ID and changes nothing", async () => {
    const { app, service } = makeApp();
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/payments/return?tx_ref=${ORDER_ID}&transaction_id=123`);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).toContain("Payment received");
      expect(body).toContain(ORDER_ID);
      expect(body).toContain("123");
      expect(service.checkout).not.toHaveBeenCalled();
      expect(service.getOrder).not.toHaveBeenCalled();
      expect(service.cancelOrder).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });
});
