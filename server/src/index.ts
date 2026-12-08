// Copied from rota: server/src/index.ts (9eb0544). Changes: Phase 0 wiring only (app, pool, redis, sentry).
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { checkDatabase, closePool } from "./db/pool.js";
import { getErrorMessage } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { checkRedis, closeRedis } from "./lib/redis.js";
import { initSentry } from "./lib/sentry.js";

initSentry({ dsn: env.SENTRY_DSN, environment: env.NODE_ENV });

const app = createApp({
  checkDatabase,
  checkRedis: () => checkRedis(env.REDIS_URL),
  trustProxyHops: env.TRUST_PROXY_HOPS,
});

const server = app.listen(env.PORT, "0.0.0.0", () => {
  logger.info("server listening", { port: env.PORT });
});

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info("shutdown requested", { signal });

  let exitCode = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  } catch (error) {
    logger.error("failed to close http server", {
      error: getErrorMessage(error),
    });
    exitCode = 1;
  }

  try {
    await closeRedis();
  } catch (error) {
    logger.error("failed to close redis", {
      error: getErrorMessage(error),
    });
    exitCode = 1;
  }

  try {
    await closePool();
  } catch (error) {
    logger.error("failed to close database pool", {
      error: getErrorMessage(error),
    });
    exitCode = 1;
  }

  process.exit(exitCode);
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
