// Copied from rota: server/src/configuration-free-imports.test.ts (9eb0544). Changes: Phase 0 module set and settings only.
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const settings = [
  "NODE_ENV",
  "PORT",
  "DATABASE_URL",
  "DATABASE_URL_DIRECT",
  "DATABASE_READ_URL",
  "REDIS_URL",
  "TRUST_PROXY_HOPS",
  "SENTRY_DSN",
  "PUBLIC_API_URL",
  "CACHE_ENABLED",
  "RUN_WORKER",
] as const;

const saved = new Map<string, string | undefined>();
const srcRoot = dirname(fileURLToPath(import.meta.url));

const modules = [
  "app.ts",
  "lib/errors.ts",
  "lib/logger.ts",
  "lib/redis.ts",
  "lib/sentry.ts",
  "middleware/errorHandler.ts",
  "db/client.ts",
].map((file) => join(srcRoot, file));

describe("configuration-free imports", () => {
  beforeAll(() => {
    for (const name of settings) {
      saved.set(name, process.env[name]);
      delete process.env[name];
    }
  });

  afterAll(() => {
    for (const [name, value] of saved) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  it("every listed module imports without configuration", async () => {
    expect(modules.length).toBeGreaterThan(0);

    for (const file of modules) {
      const imported = await import(pathToFileURL(file).href);
      expect(imported).toBeDefined();
    }
  }, 30_000);
});
