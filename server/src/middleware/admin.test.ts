import type { Server } from "node:http";

import express from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createTokenIssuer } from "../lib/tokens.js";
import { errorHandler } from "./errorHandler.js";
import { requireAdmin } from "./auth.js";
import { createAuthService } from "../modules/auth/service.js";
import {
  FakeAuthRepository,
  createFakePasswords,
  startServer,
  testRefreshTtlDays,
  testTokenConfig,
} from "../test/helpers.js";

async function closeServer(server: Server | undefined): Promise<void> {
  if (server === undefined) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("requireAdmin", () => {
  let server: Server | undefined;

  afterEach(async () => {
    const running = server;
    server = undefined;
    await closeServer(running);
  });

  it("rejects a customer, allows an admin, and re-checks role on every request", async () => {
    const repository = new FakeAuthRepository();
    const user = await repository.createUser("admin@example.com", "fake:correct horse battery staple");
    const service = createAuthService({
      repository,
      passwords: createFakePasswords(),
      tokens: createTokenIssuer(testTokenConfig),
      refreshTtlDays: testRefreshTtlDays,
    });
    const tokens = createTokenIssuer(testTokenConfig);
    const accessToken = await tokens.sign(user.id);

    const app = express();
    app.get("/admin/check", requireAdmin(service), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    const started = await startServer(app);
    server = started.server;

    const customerRes = await fetch(`${started.baseUrl}/admin/check`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(customerRes.status).toBe(403);
    expect(await customerRes.json()).toEqual({ error: "Forbidden", code: "FORBIDDEN" });

    user.role = "admin";
    const adminRes = await fetch(`${started.baseUrl}/admin/check`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(adminRes.status).toBe(200);
    expect(await adminRes.json()).toEqual({ ok: true });

    user.role = "customer";
    const demotedRes = await fetch(`${started.baseUrl}/admin/check`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(demotedRes.status).toBe(403);
    expect(await demotedRes.json()).toEqual({ error: "Forbidden", code: "FORBIDDEN" });
  });
});
