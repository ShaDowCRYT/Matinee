// Copied from rota: server/src/middleware/rateLimit.test.ts (9eb0544). Changes: updated for PTTL Retry-After and added remaining-window assertion.
import { describe, expect, it } from "vitest";

import { createRedisFixedWindowLimiter } from "./rateLimit.js";
import type { RedisLike } from "./rateLimit.js";

class FakeRedis implements RedisLike {
  private readonly values = new Map<string, number>();
  private readonly expiries = new Map<string, number>();
  now = 1_000_000;

  async eval(_script: string, keys: readonly string[], args: readonly (string | number)[]): Promise<unknown> {
    const key = String(keys[0]);
    const windowMs = Number(args[0]) * 1000;
    const count = (this.values.get(key) ?? 0) + 1;
    this.values.set(key, count);
    if (!this.expiries.has(key)) {
      this.expiries.set(key, this.now + windowMs);
    }
    const pttl = Math.max(0, (this.expiries.get(key) ?? this.now) - this.now);
    return [count, pttl];
  }
}

describe("rate limiter", () => {
  it("allows requests under the limit", async () => {
    const limiter = createRedisFixedWindowLimiter(new FakeRedis());
    await expect(limiter.consume("key", 3, 60)).resolves.toBeUndefined();
  });

  it("blocks when the limit is exceeded", async () => {
    const limiter = createRedisFixedWindowLimiter(new FakeRedis());
    await limiter.consume("key", 1, 60);
    await expect(limiter.consume("key", 1, 60)).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
    });
  });

  it("returns remaining seconds in Retry-After", async () => {
    const redis = new FakeRedis();
    const limiter = createRedisFixedWindowLimiter(redis);
    await limiter.consume("key", 1, 60);
    redis.now += 20_000;
    try {
      await limiter.consume("key", 1, 60);
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as { headers?: Record<string, string> }).headers?.["Retry-After"]).toBe("40");
    }
  });

  it("fails closed when Redis is down", async () => {
    const redis = new FakeRedis();
    redis.eval = async () => { throw new Error("redis down"); };
    const limiter = createRedisFixedWindowLimiter(redis);
    await expect(limiter.consume("key", 10, 60)).rejects.toMatchObject({
      status: 503,
      code: "RATE_LIMIT_UNAVAILABLE",
    });
  });
});
