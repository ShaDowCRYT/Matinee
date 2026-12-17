// Copied from rota: server/src/modules/billing/idempotency.test.ts (9eb0544). Changes: Matinee checkout request shape.
import { describe, expect, it } from "vitest";

import { hashIdempotencyRequest } from "./idempotency.js";

describe("idempotency hash", () => {
  const request = {
    method: "POST",
    path: "/orders/checkout",
    userId: "u1",
    showtimeId: "s1",
    seatIds: ["a", "b"],
  };

  it("hashes canonical request shape deterministically", () => {
    const a = hashIdempotencyRequest(request);
    const b = hashIdempotencyRequest({
      seatIds: ["a", "b"],
      showtimeId: "s1",
      userId: "u1",
      path: "/orders/checkout",
      method: "POST",
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });

  it("changes when request differs", () => {
    const a = hashIdempotencyRequest(request);
    const c = hashIdempotencyRequest({ ...request, seatIds: ["a", "c"] });
    expect(a).not.toBe(c);
  });
});
