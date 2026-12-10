import { describe, expect, it, vi } from "vitest";

import { createTmdbClient } from "./client.js";
import { TmdbNotFoundError, TmdbUnavailableError } from "./mapper.js";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("tmdb client", () => {
  it("retries 5xx then succeeds and sends bearer token header", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchFn = vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      if (calls.length < 3) return jsonResponse({ error: "nope" }, 503);
      return jsonResponse({ ok: true });
    });

    const client = createTmdbClient({
      baseUrl: "https://api.themoviedb.org/3",
      token: "secret-token",
      fetchFn,
      sleep: async () => {},
      random: () => 0,
    });

    await expect(client.getJson("/movie/now_playing", { page: 1 })).resolves.toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    const first = calls[0];
    expect(first.url).toContain("/movie/now_playing");
    expect(first.url).not.toContain("secret-token");
    expect(first.url).not.toContain("api_key");
    const headers = new Headers(first.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer secret-token");
  });

  it("does not retry 404", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ status_code: 34 }, 404));
    const client = createTmdbClient({
      baseUrl: "https://api.themoviedb.org/3",
      token: "x",
      fetchFn,
      sleep: async () => {},
    });

    await expect(client.getJson("/movie/999", {})).rejects.toBeInstanceOf(TmdbNotFoundError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("retries 429 when Retry-After is small", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 429, { "retry-after": "1" }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200));
    const sleep = vi.fn(async () => {});
    const client = createTmdbClient({
      baseUrl: "https://api.themoviedb.org/3",
      token: "x",
      fetchFn,
      sleep,
      random: () => 0,
    });

    await expect(client.getJson("/movie/now_playing", {})).resolves.toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("fails 429 without retry when Retry-After is too large", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({}, 429, { "retry-after": "60" }));
    const client = createTmdbClient({
      baseUrl: "https://api.themoviedb.org/3",
      token: "x",
      fetchFn,
      sleep: async () => {},
    });

    await expect(client.getJson("/movie/now_playing", {})).rejects.toBeInstanceOf(TmdbUnavailableError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("treats timeout as retryable", async () => {
    const timeoutErr = Object.assign(new Error("timeout"), { name: "TimeoutError" });
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200));
    const client = createTmdbClient({
      baseUrl: "https://api.themoviedb.org/3",
      token: "x",
      fetchFn,
      sleep: async () => {},
      random: () => 0,
    });

    await expect(client.getJson("/movie/now_playing", {})).resolves.toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
