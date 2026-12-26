import { describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import { createTokenIssuer } from "../../lib/tokens.js";
import {
  createFakePasswords,
  createTestAuthService,
  FakeAuthRepository,
  permissiveLimiter,
  startServer,
  testTokenConfig,
} from "../../test/helpers.js";
import { createAuthRouter } from "./routes.js";
import { createAuthService } from "./service.js";
import type { PasswordPolicyResult } from "./passwordPolicy.js";

const EMAIL = "oldmember@example.com";
const WEAK = "password123";
const STRONG = "violet lantern harbour quietly";

const rejectWeak = async (password: string): Promise<PasswordPolicyResult> =>
  password === STRONG ? { ok: true } : { ok: false, reasons: ["TOO_COMMON"] };

async function callApi(baseUrl: string, path: string, body: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe("auth service", () => {
  it("calls the dummy verify path for an unknown email so timing matches a wrong password", async () => {
    const repository = new FakeAuthRepository();
    repository.byEmail.set(EMAIL, {
      id: "existing-user",
      email: EMAIL,
      role: "customer",
      passwordHash: "fake:correct-password",
    });
    const dummyHashes: string[] = [];
    const { passwords } = createTestAuthService(repository);
    const guarded = createAuthService({
      repository,
      passwords,
      tokens: createTokenIssuer(testTokenConfig),
      refreshTtlDays: 30,
      onDummyVerify: (hash) => dummyHashes.push(hash),
    });

    await expect(guarded.login("nobody@example.com", "wrong-password")).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
    expect(dummyHashes).toHaveLength(1);
    expect(dummyHashes[0]).toBe("fake:timing-equalisation-value");
    expect(passwords.verifyCalls).toBe(1);

    await expect(guarded.login(EMAIL, "wrong-password")).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
    expect(dummyHashes).toHaveLength(1);
    expect(passwords.verifyCalls).toBe(2);
  });

  it("still signs in an old weak password when the signup policy is active", async () => {
    const repository = new FakeAuthRepository();
    repository.byEmail.set(EMAIL, {
      id: "legacy-user",
      email: EMAIL,
      role: "customer",
      passwordHash: "fake:password123",
    });
    const { passwords } = createTestAuthService(repository);
    const guarded = createAuthService({
      repository,
      passwords,
      tokens: createTokenIssuer(testTokenConfig),
      refreshTtlDays: 30,
      passwordValidator: rejectWeak,
    });

    const result = await guarded.login(EMAIL, WEAK);
    expect(result.user.email).toBe(EMAIL);
    await expect(guarded.signup("new@example.com", WEAK)).rejects.toMatchObject({
      status: 400,
      code: "WEAK_PASSWORD",
      details: { reasons: ["TOO_COMMON"] },
    });
  });

  it("returns the WEAK_PASSWORD body shape with reasons and preserves EMAIL_TAKEN", async () => {
    const repository = new FakeAuthRepository();
    repository.byEmail.set(EMAIL, {
      id: "existing-user",
      email: EMAIL,
      role: "customer",
      passwordHash: "fake:some-hash",
    });
    const service = createAuthService({
      repository,
      passwords: createFakePasswords(),
      tokens: createTokenIssuer(testTokenConfig),
      refreshTtlDays: 30,
      passwordValidator: async () => ({ ok: false, reasons: ["TOO_SHORT", "BREACHED"] }),
    });
    const app = createApp({
      checkDatabase: async () => undefined,
      checkRedis: async () => true,
      trustProxyHops: 0,
      authRouter: createAuthRouter(service, permissiveLimiter),
    });
    const { server, baseUrl } = await startServer(app);
    try {
      const weak = await callApi(baseUrl, "/auth/signup", {
        email: "new@example.com",
        password: "short",
      });
      expect(weak.status).toBe(400);
      expect(weak.body).toEqual({
        error: "Weak password",
        code: "WEAK_PASSWORD",
        details: { reasons: ["TOO_SHORT", "BREACHED"] },
      });

      const taken = await callApi(baseUrl, "/auth/signup", {
        email: EMAIL,
        password: WEAK,
      });
      expect(taken.status).toBe(409);
      expect(taken.body).toEqual({ error: "Email already in use", code: "EMAIL_TAKEN" });

      const longEmail = `${"a".repeat(250)}@example.com`;
      const longSignupEmail = await callApi(baseUrl, "/auth/signup", {
        email: longEmail,
        password: STRONG,
      });
      expect(longSignupEmail.status).toBe(400);
      expect(longSignupEmail.body.code).toBe("INVALID_REQUEST");

      const longLoginEmail = await callApi(baseUrl, "/auth/login", {
        email: longEmail,
        password: WEAK,
      });
      expect(longLoginEmail.status).toBe(400);
      expect(longLoginEmail.body.code).toBe("INVALID_REQUEST");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

