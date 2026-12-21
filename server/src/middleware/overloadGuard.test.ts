import { describe, expect, it } from "vitest";

import { createOverloadGuard } from "./overloadGuard.js";

function fakeResponse() {
  const headers = new Map<string, string>();
  const listeners = new Map<string, Array<() => void>>();
  return {
    statusCode: 200,
    body: undefined as unknown,
    setHeader(name: string, value: string) { headers.set(name, value); },
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; },
    on(name: string, listener: () => void) {
      const current = listeners.get(name) ?? [];
      current.push(listener);
      listeners.set(name, current);
      return this;
    },
    emit(name: string) {
      for (const listener of listeners.get(name) ?? []) listener();
    },
    headers,
  };
}

describe("overload guard", () => {
  it("returns 503 SERVER_BUSY with Retry-After when at capacity", () => {
    const guard = createOverloadGuard({ maxInflight: 0 });
    const req = { method: "POST", path: "/showtimes/1/holds" } as never;
    const res = fakeResponse();
    let nextCalls = 0;

    guard(req, res as never, () => { nextCalls += 1; });

    expect(nextCalls).toBe(0);
    expect(res.statusCode).toBe(503);
    expect((res.body as { error: { code: string } }).error.code).toBe("SERVER_BUSY");
    expect(res.headers.get("Retry-After")).toBe("2");
  });

  it("exempts health checks and the webhook", () => {
    const guard = createOverloadGuard({ maxInflight: 0 });
    const healthRes = fakeResponse();
    const webhookRes = fakeResponse();
    let nextCalls = 0;

    guard({ method: "GET", path: "/health" } as never, healthRes as never, () => { nextCalls += 1; });
    guard({ method: "POST", path: "/webhooks/flutterwave" } as never, webhookRes as never, () => { nextCalls += 1; });

    expect(nextCalls).toBe(2);
    expect(healthRes.statusCode).toBe(200);
    expect(webhookRes.statusCode).toBe(200);
  });

  it("decrements only once when a request emits both finish and close", () => {
    const maxInflight = 2;
    const guard = createOverloadGuard({ maxInflight });
    const firstRes = fakeResponse();
    let firstNextCalls = 0;

    guard({ method: "POST", path: "/showtimes/1/holds" } as never, firstRes as never, () => { firstNextCalls += 1; });
    expect(firstNextCalls).toBe(1);
    expect(guard.inflightCount()).toBe(1);

    firstRes.emit("finish");
    expect(guard.inflightCount()).toBe(0);
    firstRes.emit("close");
    expect(guard.inflightCount()).toBe(0);

    let acceptedNextCalls = 0;
    for (let index = 0; index < maxInflight; index += 1) {
      const res = fakeResponse();
      guard({ method: "POST", path: "/showtimes/1/holds" } as never, res as never, () => { acceptedNextCalls += 1; });
    }
    expect(acceptedNextCalls).toBe(maxInflight);

    const shedRes = fakeResponse();
    let shedNextCalls = 0;
    guard({ method: "POST", path: "/showtimes/1/holds" } as never, shedRes as never, () => { shedNextCalls += 1; });
    expect(shedNextCalls).toBe(0);
    expect(shedRes.statusCode).toBe(503);
    expect((shedRes.body as { error: { code: string } }).error.code).toBe("SERVER_BUSY");
    expect(guard.inflightCount()).toBe(maxInflight);
  });
});
