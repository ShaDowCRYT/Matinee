import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import { describe, expect, it, vi } from "vitest";

import { createFakeRefundQueue } from "../../jobs/refundsQueueAdapter.js";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/types.js";
import type { HoldStore } from "../holds/store.js";
import { createAdminRouter } from "./routes.js";
import { createAdminService } from "./service.js";
import type { AdminRepository } from "./types.js";

const showtimeId = "33333333-3333-4333-8333-333333333333";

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

function makeApp(repository: AdminRepository, role: AuthUser["role"] = "customer") {
  const user: AuthUser = { id: "user-1", email: "user@example.com", role };
  const authService: AuthService = {
    signup: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    verifyAccessToken: vi.fn(async (token: string) => (token === "valid" ? user.id : undefined)),
    loadUserById: vi.fn(async () => user),
  };
  const holdStore = {
    hold: vi.fn(),
    release: vi.fn(async () => "RELEASED" as const),
    refresh: vi.fn(),
    readHoldUserIds: vi.fn(),
    readHoldTtls: vi.fn(),
  } as unknown as HoldStore;
  const app = express();
  app.use(express.json());
  app.use(
    createAdminRouter(
      createAdminService({ repository, queue: createFakeRefundQueue(), holdStore }),
      authService,
    ),
  );
  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const err = error as { status?: number; message?: string; code?: string };
      res.status(err.status ?? 500).json({ error: err.message ?? "error", code: err.code ?? "ERROR" });
    },
  );
  return app;
}

describe("admin routes", () => {
  it("rejects unauthenticated cancellation", async () => {
    const server = await withServer(makeApp({ async cancelShowtime() { return undefined; } }));
    try {
      const response = await fetch(`${server.url}/admin/showtimes/${showtimeId}/cancel`, {
        method: "POST",
      });
      expect(response.status).toBe(401);
    } finally {
      await server.close();
    }
  });

  it("rejects a customer cancellation with 403", async () => {
    const server = await withServer(makeApp({ async cancelShowtime() { return undefined; } }));
    try {
      const response = await fetch(`${server.url}/admin/showtimes/${showtimeId}/cancel`, {
        method: "POST",
        headers: { authorization: "Bearer valid" },
      });
      expect(response.status).toBe(403);
    } finally {
      await server.close();
    }
  });

  it("allows an admin to cancel a showtime", async () => {
    const app = makeApp(
      {
        async cancelShowtime(id) {
          return {
            showtimeId: id,
            newlyCancelled: true,
            screenId: "screen-1",
            tmdbId: 100,
            cinemaId: "cinema-1",
            startsAt: new Date("2026-12-20T12:00:00Z"),
            refundableOrders: [],
            failedOrders: [],
          };
        },
      },
      "admin",
    );
    const server = await withServer(app);
    try {
      const response = await fetch(`${server.url}/admin/showtimes/${showtimeId}/cancel`, {
        method: "POST",
        headers: { authorization: "Bearer valid" },
      });
      const body = (await response.json()) as { status: string; refundCount: number };
      expect(response.status).toBe(200);
      expect(body.status).toBe("cancelled");
      expect(body.refundCount).toBe(0);
    } finally {
      await server.close();
    }
  });

  it("rejects an invalid showtime id", async () => {
    const server = await withServer(
      makeApp({ async cancelShowtime() { return undefined; } }, "admin"),
    );
    try {
      const response = await fetch(`${server.url}/admin/showtimes/not-a-uuid/cancel`, {
        method: "POST",
        headers: { authorization: "Bearer valid" },
      });
      expect(response.status).toBe(400);
    } finally {
      await server.close();
    }
  });
});
