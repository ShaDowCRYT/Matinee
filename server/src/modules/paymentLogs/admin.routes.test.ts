import express from "express";
import { describe, expect, it, vi } from "vitest";

import { createAdminRouter } from "../admin/routes.js";
import { createAdminService } from "../admin/service.js";
import type { AdminRepository } from "../admin/types.js";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/types.js";
import { MemoryPaymentLogRepository } from "../../test/paymentLogs.js";
import { createPaymentLogService } from "./service.js";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CUSTOMER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function withServer(app: express.Express) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected TCP address");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

function makeApp(options: { role: AuthUser["role"]; repository: MemoryPaymentLogRepository }) {
  const user: AuthUser = {
    id: options.role === "admin" ? ADMIN_ID : CUSTOMER_ID,
    email: options.role === "admin" ? "admin@example.com" : "customer@example.com",
    role: options.role,
  };
  const authService: AuthService = {
    signup: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    verifyAccessToken: vi.fn(async (token: string) => (token === "valid" ? user.id : undefined)),
    loadUserById: vi.fn(async () => user),
  };
  const adminRepository: AdminRepository = {
    async cancelShowtime() {
      return undefined;
    },
    async orderExists(orderId) {
      return orderId === ORDER_ID;
    },
  };
  const paymentLogs = createPaymentLogService({
    repository: options.repository,
    now: () => new Date("2026-12-31T09:00:00.000Z"),
  });
  const service = createAdminService({
    repository: adminRepository,
    holdStore: { release: async () => "NOT_OWNER" as const },
    paymentLogs,
  });
  const app = express();
  app.use(createAdminRouter(service, authService));
  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const err = error as { status?: number; message?: string; code?: string };
      res.status(err.status ?? 500).json({ error: err.message ?? "error", code: err.code ?? "ERROR" });
    },
  );
  return app;
}

function seedRows(repository: MemoryPaymentLogRepository): void {
  repository.rows.push(
    {
      id: "row-2",
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      provider: "flutterwave",
      providerTxId: "9001",
      event: "PAYMENT_CONFIRMED",
      fromStatus: "pending_payment",
      toStatus: "paid",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "webhook_verified",
      actorType: "provider",
      actorId: null,
      requestId: "event-1",
      dedupeKey: `payment-confirmed:${ORDER_ID}`,
      metadata: {
        httpStatus: 200,
        password: "do-not-return",
        email: "buyer@example.com",
      },
      createdAt: new Date("2026-12-31T09:02:00.000Z"),
    },
    {
      id: "row-1",
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      provider: "flutterwave",
      providerTxId: null,
      event: "CHECKOUT_INITIATED",
      fromStatus: null,
      toStatus: "pending_payment",
      amountCents: 1350,
      currency: "USD",
      reasonCode: "checkout_created",
      actorType: "user",
      actorId: CUSTOMER_ID,
      requestId: "request-1",
      dedupeKey: `checkout-initiated:${ORDER_ID}`,
      metadata: { seatCount: 1 },
      createdAt: new Date("2026-12-31T09:01:00.000Z"),
    },
  );
}

describe("admin order payment log endpoint", () => {
  it("returns 403 for a customer", async () => {
    const repository = new MemoryPaymentLogRepository();
    seedRows(repository);
    const server = await withServer(makeApp({ role: "customer", repository }));
    try {
      const response = await fetch(`${server.url}/admin/orders/${ORDER_ID}/payment-log`, {
        headers: { authorization: "Bearer valid" },
      });
      expect(response.status).toBe(403);
      expect(((await response.json()) as { code: string }).code).toBe("FORBIDDEN");
    } finally {
      await server.close();
    }
  });

  it("returns events oldest first with only allow-listed metadata for an admin", async () => {
    const repository = new MemoryPaymentLogRepository();
    seedRows(repository);
    const server = await withServer(makeApp({ role: "admin", repository }));
    try {
      const response = await fetch(`${server.url}/admin/orders/${ORDER_ID}/payment-log`, {
        headers: { authorization: "Bearer valid" },
      });
      const body = (await response.json()) as {
        orderId: string;
        events: Array<Record<string, unknown>>;
      };
      expect(response.status).toBe(200);
      expect(body.orderId).toBe(ORDER_ID);
      expect(body.events.map((event) => event.event)).toEqual([
        "CHECKOUT_INITIATED",
        "PAYMENT_CONFIRMED",
      ]);
      expect(body.events[0]).toEqual({
        event: "CHECKOUT_INITIATED",
        from: null,
        to: "pending_payment",
        amountCents: 1350,
        currency: "USD",
        reasonCode: "checkout_created",
        actorType: "user",
        createdAt: "2026-12-31T09:01:00.000Z",
        metadata: { seatCount: 1 },
      });
      expect(body.events[1]?.metadata).toEqual({ httpStatus: 200 });
      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain("do-not-return");
      expect(serialized).not.toContain("buyer@example.com");
    } finally {
      await server.close();
    }
  });

  it("returns 404 for an unknown order", async () => {
    const repository = new MemoryPaymentLogRepository();
    const server = await withServer(makeApp({ role: "admin", repository }));
    try {
      const response = await fetch(
        `${server.url}/admin/orders/99999999-9999-4999-8999-999999999999/payment-log`,
        { headers: { authorization: "Bearer valid" } },
      );
      expect(response.status).toBe(404);
    } finally {
      await server.close();
    }
  });
});
