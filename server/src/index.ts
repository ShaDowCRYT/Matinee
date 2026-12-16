// Copied from rota: server/src/index.ts (9eb0544). Changes: Phase 1 wires auth and rate limiter; Phase 4 adds TMDB/holds; Phase 5a adds orders, webhook queue, worker, and Flutterwave wiring.
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { checkDatabase, closePool, getDatabase, getReadDatabase } from "./db/pool.js";
import { getErrorMessage } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { createPasswordService } from "./lib/password.js";
import { checkRedis, closeRedis, createRedisAdapter, getRedis } from "./lib/redis.js";
import { initSentry } from "./lib/sentry.js";
import { createTokenIssuer } from "./lib/tokens.js";
import { createRedisFixedWindowLimiter } from "./middleware/rateLimit.js";
import { createAuthRepository } from "./modules/auth/repository.js";
import { createAuthRouter } from "./modules/auth/routes.js";
import { createAuthService } from "./modules/auth/service.js";
import { configureReadYourWrites, createRedisReadYourWrites } from "./db/readYourWrites.js";
import { createTmdbClient, createTmdbService } from "./providers/tmdb/index.js";
import { createMoviesRouter } from "./modules/movies/routes.js";
import { createMoviesService } from "./modules/movies/service.js";
import { createCatalogueRepository } from "./modules/catalogue/repository.js";
import { createCatalogueRouter } from "./modules/catalogue/routes.js";
import { createCatalogueService } from "./modules/catalogue/service.js";
import { createAllowAllAdmissionChecker } from "./modules/holds/admission.js";
import { createHoldsRepository } from "./modules/holds/repository.js";
import { createHoldsRouter } from "./modules/holds/routes.js";
import { createHoldsService } from "./modules/holds/service.js";
import { createHoldStore } from "./modules/holds/store.js";
import { createIdempotencyRepository } from "./modules/orders/idempotencyRepository.js";
import { createOrdersRepository } from "./modules/orders/repository.js";
import { createOrdersRouter } from "./modules/orders/routes.js";
import { createOrdersService } from "./modules/orders/service.js";
import { createFlutterwaveProvider } from "./providers/payments/flutterwave.js";
import { createPaymentQueue, createPaymentWorker } from "./jobs/paymentsQueue.js";
import { createPaymentQueueAdapter } from "./jobs/paymentsQueueAdapter.js";
import { createPaymentRepository } from "./modules/payments/repository.js";
import { createPaymentsService } from "./modules/payments/service.js";
import { createPaymentsWebhookRouter } from "./modules/payments/webhook.js";
import { createPaymentsWebhookWorker } from "./modules/payments/worker.js";

initSentry({ dsn: env.SENTRY_DSN, environment: env.NODE_ENV });

const redis = getRedis(env.REDIS_URL);
configureReadYourWrites(createRedisReadYourWrites(redis));

const authService = createAuthService({
  repository: createAuthRepository(getDatabase(), getReadDatabase()),
  passwords: createPasswordService(),
  tokens: createTokenIssuer({
    secret: env.JWT_ACCESS_SECRET ?? "dev-only-secret-change-me-please-32-chars",
    ttlSeconds: 15 * 60,
  }),
  refreshTtlDays: 30,
});

const cacheStore = {
  get: (key: string) => redis.get(key),
  set: (key: string, value: string, mode: "EX", seconds: number) =>
    redis.set(key, value, mode, seconds),
  del: (...keys: string[]) => redis.del(...keys),
};

const tmdbService = createTmdbService({
  client: createTmdbClient({
    baseUrl: env.TMDB_BASE_URL,
    token: env.TMDB_API_READ_TOKEN ?? "missing-tmdb-token",
  }),
  cacheStore,
  imageBaseUrl: env.TMDB_IMAGE_BASE_URL,
  region: env.TMDB_REGION,
  language: env.TMDB_LANGUAGE,
});

const catalogueService = createCatalogueService({
  repository: createCatalogueRepository(getDatabase(), getReadDatabase()),
  cacheStore,
});

const redisAdapter = createRedisAdapter(redis);
const holdStore = createHoldStore({
  redis: {
    eval: redisAdapter.eval,
    mget: (keys: string[]) => redis.mget(keys),
    pttl: (key: string) => redis.pttl(key),
  },
  ttlSeconds: env.HOLD_TTL_SECONDS,
  maxSeatsPerShowtime: env.HOLD_MAX_SEATS_PER_SHOWTIME,
});

const holdsService = createHoldsService({
  repository: createHoldsRepository(getDatabase(), getDatabase()),
  store: holdStore,
  admission: createAllowAllAdmissionChecker(),
  cacheStore,
});

const paymentProvider =
  env.FLUTTERWAVE_SECRET_KEY !== undefined && env.FLUTTERWAVE_SECRET_HASH !== undefined
    ? createFlutterwaveProvider({
        secretKey: env.FLUTTERWAVE_SECRET_KEY,
        secretHash: env.FLUTTERWAVE_SECRET_HASH,
      })
    : undefined;

const ordersService = createOrdersService({
  db: getDatabase(),
  repository: createOrdersRepository(getDatabase()),
  idempotencyRepository: createIdempotencyRepository(),
  holdStore,
  provider: paymentProvider,
  publicApiUrl: env.PUBLIC_API_URL,
  holdTtlSeconds: env.HOLD_TTL_SECONDS,
  currency: "USD",
  serviceFeePercent: env.SERVICE_FEE_PERCENT,
  serviceFeeMinCents: env.SERVICE_FEE_MIN_CENTS,
});

const paymentRepository = createPaymentRepository(getDatabase());
const paymentQueueRuntime =
  paymentProvider !== undefined
    ? createPaymentQueue({ redisUrl: env.REDIS_URL })
    : undefined;
const paymentQueue =
  paymentQueueRuntime !== undefined
    ? createPaymentQueueAdapter(paymentQueueRuntime)
    : undefined;
const paymentsService =
  paymentProvider !== undefined && paymentQueue !== undefined
    ? createPaymentsService({
        provider: paymentProvider,
        queue: paymentQueue,
        repository: paymentRepository,
      })
    : undefined;
const paymentsWebhookRouter =
  paymentsService !== undefined
    ? createPaymentsWebhookRouter({
        service: paymentsService,
        limiter: createRedisFixedWindowLimiter(redisAdapter),
      })
    : undefined;
const paymentWorkerRuntime =
  paymentProvider !== undefined && env.RUN_WORKER
    ? createPaymentWorker(
        { redisUrl: env.REDIS_URL },
        createPaymentsWebhookWorker({
          provider: paymentProvider,
          repository: paymentRepository,
          holdStore,
          cacheStore,
        }),
      )
    : undefined;

const app = createApp({
  checkDatabase,
  checkRedis: () => checkRedis(env.REDIS_URL),
  trustProxyHops: env.TRUST_PROXY_HOPS,
  authRouter: createAuthRouter(authService, createRedisFixedWindowLimiter(redisAdapter)),
  moviesRouter: createMoviesRouter(createMoviesService(tmdbService)),
  catalogueRouter: createCatalogueRouter(catalogueService),
  holdsRouter: createHoldsRouter(holdsService, authService),
  ordersRouter: createOrdersRouter(ordersService, authService),
  paymentsWebhookRouter,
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
    if (paymentWorkerRuntime !== undefined) {
      await paymentWorkerRuntime.close();
    }
  } catch (error) {
    logger.error("failed to close payment worker", {
      error: getErrorMessage(error),
    });
    exitCode = 1;
  }

  try {
    if (paymentQueueRuntime !== undefined) {
      await paymentQueueRuntime.close();
    }
  } catch (error) {
    logger.error("failed to close payment queue", {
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
