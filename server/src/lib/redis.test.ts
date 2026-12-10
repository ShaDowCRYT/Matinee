// New for Matinee Phase 1: covers the Redis eval adapter that only this layer uses.
import { describe, expect, it, vi } from "vitest";

import { createRedisAdapter } from "./redis.js";

describe("redis eval adapter", () => {
  it("calls ioredis eval as (script, keys.length, ...keys, ...args)", async () => {
    const evalMock = vi.fn().mockResolvedValue(2);
    const adapter = createRedisAdapter({ eval: evalMock });

    const result = await adapter.eval(
      "return redis.call('INCR', KEYS[1])",
      ["hold:1", "hold:2"],
      ["seat", 60],
    );

    expect(evalMock).toHaveBeenCalledTimes(1);
    expect(evalMock).toHaveBeenCalledWith(
      "return redis.call('INCR', KEYS[1])",
      2,
      "hold:1",
      "hold:2",
      "seat",
      60,
    );
    expect(result).toBe(2);
  });
});
