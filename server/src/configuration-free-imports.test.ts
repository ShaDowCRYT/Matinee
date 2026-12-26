// Copied from rota: server/src/configuration-free-imports.test.ts (9eb0544). Changes: Phase 0 module set, Phase 4 settings, Phase 5a orders/payments modules, and Phase 5b tickets/admin modules.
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
  "HOLD_TTL_SECONDS",
  "HOLD_MAX_SEATS_PER_SHOWTIME",
  "SERVICE_FEE_PERCENT",
  "SERVICE_FEE_MIN_CENTS",
  "FLUTTERWAVE_SECRET_KEY",
  "FLUTTERWAVE_SECRET_HASH",
  "TICKET_SIGNING_SECRET",
  "PASSWORD_BREACH_CHECK",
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
  "modules/orders/pricing.ts",
  "modules/orders/schema.ts",
  "modules/orders/types.ts",
  "modules/orders/idempotency.ts",
  "modules/orders/idempotencyRepository.ts",
  "modules/orders/repository.ts",
  "modules/orders/state.ts",
  "modules/orders/service.ts",
  "modules/orders/routes.ts",
  "modules/admin/repository.ts",
  "modules/admin/routes.ts",
  "modules/admin/service.ts",
  "modules/payments/schema.ts",
  "modules/payments/types.ts",
  "modules/payments/repository.ts",
  "modules/payments/paymentApply.ts",
  "modules/payments/service.ts",
  "modules/payments/webhook.ts",
  "modules/payments/worker.ts",
  "jobs/paymentsQueue.ts",
  "jobs/paymentsQueueAdapter.ts",
  "lib/tickets.ts",
  "modules/tickets/repository.ts",
  "modules/tickets/routes.ts",
  "modules/tickets/service.ts",
  "providers/payments/types.ts",
  "providers/payments/flutterwave.ts",
  "providers/payments/fake.ts",
  "modules/auth/commonPasswords.ts",
  "modules/auth/passwordPolicy.ts",
  "modules/auth/schema.ts",
  "modules/auth/service.ts",
  "modules/auth/routes.ts",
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
