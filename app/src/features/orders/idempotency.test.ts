import { describe, expect, it } from "vitest";

import { createIdempotencyKey, createIdempotencyStore } from "./idempotency";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function deterministicRandom() {
  let index = 0;
  return () => {
    const value = (index % 16) / 16;
    index += 1;
    return value;
  };
}

describe("idempotency key helper", () => {
  it("creates a UUID v4 shaped key with Math.random", () => {
    expect(createIdempotencyKey()).toMatch(UUID_V4);
  });

  it("is deterministic for an injected random source", () => {
    const first = createIdempotencyKey(deterministicRandom());
    const second = createIdempotencyKey(deterministicRandom());
    expect(first).toBe(second);
    expect(first).toMatch(UUID_V4);
  });

  it("keeps one key for retries of the same attempt and creates a new key for a new seat set", () => {
    let counter = 0;
    const store = createIdempotencyStore(() => `key-${(counter += 1)}`);
    const first = store.keyFor("show-1:A1,A2");
    const retry = store.keyFor("show-1:A1,A2");
    expect(retry).toBe(first);
    const differentSeats = store.keyFor("show-1:A1,A3");
    expect(differentSeats).not.toBe(first);
  });

  it("creates a new key for a new visit", () => {
    let counter = 0;
    const makeKey = () => `key-${(counter += 1)}`;
    const firstVisit = createIdempotencyStore(makeKey).keyFor("show-1:A1,A2");
    const secondVisit = createIdempotencyStore(makeKey).keyFor("show-1:A1,A2");
    expect(secondVisit).not.toBe(firstVisit);
  });

  it("creates a new key after reset even for the same signature", () => {
    let counter = 0;
    const store = createIdempotencyStore(() => `key-${(counter += 1)}`);
    const first = store.keyFor("show-1:A1");
    store.reset();
    expect(store.keyFor("show-1:A1")).not.toBe(first);
  });
});
