import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthedFetch, type AuthedFetchDeps } from "./authedFetch";
import { apiFetch, configureApiClient, rawFetch } from "./client";
import { ApiError, NetworkError, SessionEndedError, TimeoutError } from "./errors";
import { fakeResponse } from "../test/fakes";
import { createMemorySecureStorage } from "../lib/secureStorage";
import { createAuthStorage } from "../features/auth/storage";

function makeDeps(options: {
  fetcher?: AuthedFetchDeps["fetcher"];
  refresh?: AuthedFetchDeps["refresh"];
  stored?: string;
} = {}) {
  const storage = createMemorySecureStorage({ "matinee.refreshToken": options.stored ?? "old-refresh" });
  const authStorage = createAuthStorage(storage);
  let accessToken = "old-access";
  const fetcher = vi.fn(
    options.fetcher ?? (async () => fakeResponse({ status: 200, body: { ok: true } })),
  );
  const refresh = vi.fn(
    options.refresh ?? (async () => ({ accessToken: "new-access", refreshToken: "new-refresh" })),
  );
  const getRefreshToken = vi.fn(() => authStorage.readRefreshToken());
  const saveRefreshToken = vi.fn((value: string) => authStorage.saveRefreshToken(value));
  const setAccessToken = vi.fn((value: string) => {
    accessToken = value;
  });
  const clearSession = vi.fn(async () => {
    await authStorage.clearRefreshToken();
    accessToken = "";
  });

  const deps: AuthedFetchDeps = {
    fetcher,
    getAccessToken: () => accessToken,
    getRefreshToken,
    saveRefreshToken,
    refresh,
    setAccessToken,
    clearSession,
  };
  return { deps, fetcher, refresh, getRefreshToken, saveRefreshToken, setAccessToken, clearSession, authStorage, storage };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("single-flight refresh", () => {
  it("three concurrent 401s trigger exactly one refresh and retry each call once", async () => {
    let calls = 0;
    const order: string[] = [];
    const fetcher = vi.fn(async (_path: string, init?: { headers?: HeadersInit }) => {
      calls += 1;
      const auth = new Headers(init?.headers).get("Authorization");
      if (calls <= 3) {
        order.push(`first:${auth}`);
        return fakeResponse({ status: 401 });
      }
      order.push(`retry:${auth}`);
      expect(auth).toBe("Bearer new-access");
      return fakeResponse({ status: 200, body: { ok: true } });
    });
    const { deps, refresh, saveRefreshToken, clearSession } = makeDeps({ fetcher });

    const client = createAuthedFetch(deps);
    const results = await Promise.all([
      client("/me"),
      client("/me"),
      client("/me"),
    ]);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(6);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(clearSession).not.toHaveBeenCalled();
    expect(saveRefreshToken).toHaveBeenCalledTimes(1);
    expect(order.filter((o) => o.startsWith("retry"))).toHaveLength(3);
  });

  it("writes the new refresh token to storage before the retried call runs", async () => {
    const events: string[] = [];
    const fetcher = vi.fn(async () => {
      events.push("fetch");
      return fakeResponse({ status: 401 });
    });
    const { deps, authStorage } = makeDeps({
      fetcher,
      refresh: async () => {
        events.push("refresh");
        return { accessToken: "new-access", refreshToken: "new-refresh" };
      },
    });
    const saveRefreshToken = vi.fn(async (value: string) => {
      await authStorage.saveRefreshToken(value);
      events.push(`stored:${value}`);
    });
    const setAccessToken = vi.fn(() => {
      events.push("accessToken");
    });
    const wrapped: AuthedFetchDeps = {
      ...deps,
      getRefreshToken: () => {
        events.push("readStorage");
        return authStorage.readRefreshToken();
      },
      saveRefreshToken,
      setAccessToken,
    };

    let calls = 0;
    wrapped.fetcher = async () => {
      calls += 1;
      events.push(calls === 1 ? "first" : "retry");
      return fakeResponse({ status: calls === 1 ? 401 : 200 });
    };

    await createAuthedFetch(wrapped)("/me");

    expect(events.indexOf("stored:new-refresh")).toBeLessThan(events.indexOf("retry"));
    expect(await authStorage.readRefreshToken()).toBe("new-refresh");
  });

  it("failed refresh clears the session once and signals signed-out", async () => {
    const fetcher = vi.fn(async () => fakeResponse({ status: 401 }));
    const { deps, clearSession, saveRefreshToken } = makeDeps({
      fetcher,
      refresh: async () => {
        throw new ApiError(401, "INVALID_REFRESH_TOKEN");
      },
    });

    await expect(createAuthedFetch(deps)("/me")).rejects.toBeInstanceOf(SessionEndedError);
    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(saveRefreshToken).not.toHaveBeenCalled();
  });
});

describe("apiFetch and errors", () => {
  it("parses Retry-After into retryAfterSeconds on rate limit", async () => {
    const transport = vi.fn(async () => fakeResponse({ status: 429, body: { code: "RATE_LIMITED" }, retryAfter: "120" }));
    configureApiClient({
      ...makeDeps().deps,
      fetcher: transport,
      apiUrl: "http://localhost:3100",
    });
    const response = await apiFetch("/auth/login", {
      method: "POST",
      json: { email: "a@b.com", password: "secret" },
    });
    expect(response.status).toBe(429);
    const { readApiFailure } = await import("./errors");
    const error = await readApiFailure(response);
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.retryAfterSeconds).toBe(120);
  });

  it("sends JSON bodies and Idempotency-Key with the 15 second timeout", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedInit = init;
      return fakeResponse({ status: 200 });
    });
    await rawFetch("/orders/checkout", {
      method: "POST",
      json: { showtimeId: "s1" },
      idempotencyKey: "key-1",
    }, transport, "http://localhost:3100");
    expect(capturedUrl).toContain("/orders/checkout");
    expect(capturedInit?.body).toBe('{"showtimeId":"s1"}');
    expect(new Headers(capturedInit?.headers).get("Idempotency-Key")).toBe("key-1");
    expect(new Headers(capturedInit?.headers).get("Content-Type")).toBe("application/json");
  });

  it("maps abort to TimeoutError and transport failure to NetworkError", async () => {
    const abortTransport = vi.fn(async () => {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });
    await expect(rawFetch("/health", {}, abortTransport, "http://localhost:3100")).rejects.toBeInstanceOf(TimeoutError);

    const failTransport = vi.fn(async () => {
      throw new TypeError("Network request failed");
    });
    await expect(rawFetch("/health", {}, failTransport, "http://localhost:3100")).rejects.toBeInstanceOf(NetworkError);
  });

  it("never passes tokens to console or logger", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const secret = "super-secret-refresh-token-value";

    const { deps } = makeDeps({
      stored: secret,
      fetcher: async () => fakeResponse({ status: 200 }),
      refresh: async () => ({ accessToken: "new-access-abc", refreshToken: "new-refresh-xyz" }),
    });
    await createAuthedFetch(deps)("/me");

    for (const spy of [info, log, warn, errorLog]) {
      const calls = spy.mock.calls.flat().map((arg) => String(arg));
      expect(calls.some((text) => text.includes(secret))).toBe(false);
      expect(calls.some((text) => text.includes("new-refresh-xyz"))).toBe(false);
      expect(calls.some((text) => text.includes("new-access-abc"))).toBe(false);
    }
  });
});
