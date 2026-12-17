// Copied from rota: server/src/config/envSchema.test.ts (9eb0544). Changes: Phase 0 variables and tests only; PORT default 3100.
import { describe, expect, it } from "vitest";

import { envSchema } from "./envSchema.js";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://localhost:5440/matinee_dev",
  REDIS_URL: "redis://localhost:6390",
};

describe("PORT", () => {
  it("defaults to 3100 and accepts a valid port", () => {
    expect(envSchema.parse(baseEnv).PORT).toBe(3100);
    expect(envSchema.parse({ ...baseEnv, PORT: "4000" }).PORT).toBe(4000);
  });

  it("rejects a port outside 1-65535", () => {
    expect(envSchema.safeParse({ ...baseEnv, PORT: "0" }).success).toBe(false);
    expect(envSchema.safeParse({ ...baseEnv, PORT: "70000" }).success).toBe(false);
  });
});

describe("required URLs", () => {
  it("rejects a missing database url", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "test",
      REDIS_URL: "redis://localhost:6390",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-postgres database url", () => {
    expect(
      envSchema.safeParse({ ...baseEnv, DATABASE_URL: "mysql://localhost/db" })
        .success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...baseEnv, DATABASE_URL: "not a url" }).success,
    ).toBe(false);
  });

  it("rejects a non-redis redis url", () => {
    expect(
      envSchema.safeParse({ ...baseEnv, REDIS_URL: "http://localhost:6390" })
        .success,
    ).toBe(false);
  });

  it("accepts postgresql and rediss schemes", () => {
    const parsed = envSchema.parse({
      ...baseEnv,
      DATABASE_URL: "postgresql://localhost/db",
      REDIS_URL: "rediss://localhost:6390",
    });
    expect(parsed.REDIS_URL).toBe("rediss://localhost:6390");
  });
});

describe("TRUST_PROXY_HOPS", () => {
  it("defaults to 0 and accepts 0-3", () => {
    expect(envSchema.parse(baseEnv).TRUST_PROXY_HOPS).toBe(0);
    expect(
      envSchema.parse({ ...baseEnv, TRUST_PROXY_HOPS: "3" }).TRUST_PROXY_HOPS,
    ).toBe(3);
  });

  it("rejects values outside 0-3", () => {
    expect(
      envSchema.safeParse({ ...baseEnv, TRUST_PROXY_HOPS: "-1" }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...baseEnv, TRUST_PROXY_HOPS: "4" }).success,
    ).toBe(false);
  });
});

describe("Phase 5a payment settings", () => {
  it("defaults service fee settings and leaves payment secrets optional", () => {
    const parsed = envSchema.parse(baseEnv);
    expect(parsed.SERVICE_FEE_PERCENT).toBe(8);
    expect(parsed.SERVICE_FEE_MIN_CENTS).toBe(50);
    expect(parsed.FLUTTERWAVE_SECRET_KEY).toBeUndefined();
    expect(parsed.FLUTTERWAVE_SECRET_HASH).toBeUndefined();
  });

  it("rejects invalid fee settings", () => {
    expect(envSchema.safeParse({ ...baseEnv, SERVICE_FEE_PERCENT: "-1" }).success).toBe(false);
    expect(envSchema.safeParse({ ...baseEnv, SERVICE_FEE_PERCENT: "101" }).success).toBe(false);
    expect(envSchema.safeParse({ ...baseEnv, SERVICE_FEE_MIN_CENTS: "10.5" }).success).toBe(false);
  });
});

describe("feature flags", () => {
  it("defaults cache and worker to true", () => {
    const parsed = envSchema.parse(baseEnv);
    expect(parsed.CACHE_ENABLED).toBe(true);
    expect(parsed.RUN_WORKER).toBe(true);
  });

  it("rejects non-boolean flag values", () => {
    expect(
      envSchema.safeParse({ ...baseEnv, CACHE_ENABLED: "yes" }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...baseEnv, RUN_WORKER: "1" }).success,
    ).toBe(false);
  });
});
