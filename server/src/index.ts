// Copied from rota: server/src/index.ts (9eb0544). Changes: Phase 1 wires auth and rate limiter; Phase 4 adds TMDB/holds; Phase 5a adds orders and payments wiring; Phase 5b adds expiry, refunds, tickets, and admin cancellation wiring; Phase 6 adds waiting room, overload guard, and route rate limits.
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { warnIfPublicApiUrlIncomplete } from "./config/publicApiUrlWarning.js";
import { checkDatabase, closePool, getDatabase, getReadDatabase } from "./db/pool.js";
import { getErrorMessage } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { createPasswordService } from "./lib/password.js";
import { createTicketSigner } from "./lib/tickets.js";
import { checkRedis, closeRedis, createRedisAdapter, getRedis } from "./lib/redis.js";
import { initSentry } from "./lib/sentry.js";
import { createTokenIssuer } from "./lib/tokens.js";
import { createOverloadGuard } from "./middleware/overloadGuard.js";
import { createFixedWindowRateLimiter, createRedisFixedWindowLimiter, hashRateLimitValue, rateLimitResponse } from "./middleware/rateLimit.js";
import { createAuthRepository } from "./modules/auth/repository.js";
import { createAuthRouter } from "./modules/auth/routes.js";
import { createAuthService } from "./modules/auth/service.js";
import { createPwnedBreachChecker, validatePassword } from "./modules/auth/passwordPolicy.js";
import { createAdminRepository } from "./modules/admin/repository.js";
import { createAdminRouter } from "./modules/admin/routes.js";
import { createAdminService } from "./modules/admin/service.js";
import { configureReadYourWrites, createRedisReadYourWrites } from "./db/readYourWrites.js";
import { createTmdbClient, createTmdbService } from "./providers/tmdb/index.js";
import { createMoviesRouter } from "./modules/movies/routes.js";
import { createMoviesService } from "./modules/movies/service.js";
import { createCatalogueRepository } from "./modules/catalogue/repository.js";
import { createCatalogueRouter } from "./modules/catalogue/routes.js";
import { createCatalogueService } from "./modules/catalogue/service.js";
import { createHoldsRepository } from "./modules/holds/repository.js";
import { createHoldsRouter } from "./modules/holds/routes.js";
import { createHoldsService } from "./modules/holds/service.js";
import { createHoldStore } from "./modules/holds/store.js";
import { createRedisAdmissionChecker } from "./modules/waitingRoom/admission.js";
import { createWaitingRoomRepository } from "./modules/waitingRoom/repository.js";
import { createWaitingRoomRouter } from "./modules/waitingRoom/routes.js";
import { createWaitingRoomService } from "./modules/waitingRoom/service.js";
import { createWaitingRoomStore } from "./modules/waitingRoom/store.js";
import { createIdempotencyRepository } from "./modules/orders/idempotencyRepository.js";
import { createOrdersRepository } from "./modules/orders/repository.js";
import { createOrdersRouter } from "./modules/orders/routes.js";
import { createOrdersService } from "./modules/orders/service.js";
import { createTicketsRepository } from "./modules/tickets/repository.js";
import { createTicketsRouter } from "./modules/tickets/routes.js";
import { createTicketsService } from "./modules/tickets/service.js";
import { createPaymentLogRepository } from "./modules/paymentLogs/repository.js";
import { createPaymentLogService } from "./modules/paymentLogs/service.js";
import { createFlutterwaveProvider } from "./providers/payments/flutterwave.js";
import { createPaymentQueue, createPaymentWorker } from "./jobs/paymentsQueue.js";
import { createPaymentQueueAdapter } from "./jobs/paymentsQueueAdapter.js";
import { createPaymentRepository } from "./modules/payments/repository.js";
import { createPaymentsService } from "./modules/payments/service.js";
import { createPaymentsWebhookRouter } from "./modules/payments/webhook.js";
import { createPaymentsWebhookWorker } from "./modules/payments/worker.js";
import { createOrdersQueue, createOrdersWorker } from "./jobs/ordersQueue.js";
import { createOrdersQueueAdapter } from "./jobs/ordersQueueAdapter.js";
import { createOrdersExpiryWorker } from "./modules/orders/expiryWorker.js";
import { createRefundQueue, createRefundWorker } from "./jobs/refundsQueue.js";
import { createRefundQueueAdapter } from "./jobs/refundsQueueAdapter.js";
import { createPaymentsRefundWorker } from "./modules/payments/refundWorker.js";
import type { RequestHandler } from "express";

initSentry({ dsn: env.SENTRY_DSN, environment: env.NODE_ENV });
warnIfPublicApiUrlIncomplete(env.NODE_ENV, env.PUBLIC_API_URL, (msg) => logger.warn(msg));

const redis = getRedis(env.REDIS_URL);
configureReadYourWrites(createRedisReadYourWrites(redis));

const breachCheck = createPwnedBreachChecker({
  enabled: env.PASSWORD_BREACH_CHECK,
  logger,
});
const authService = createAuthService({
  repository: createAuthRepository(getDatabase(), getReadDatabase()),
  passwords: createPasswordService(),
  tokens: createTokenIssuer({
    secret: env.JWT_ACCESS_SECRET ?? "dev-only-secret-change-me-please-32-chars",
    ttlSeconds: 15 * 60,
  }),
  refreshTtlDays: 30,
  passwordValidator: (password, email) => validatePassword(password, email, { breachCheck }),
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

const paymentLogs = createPaymentLogService({
  repository: createPaymentLogRepository(getDatabase()),
});

const redisAdapter = createRedisAdapter(redis);
const holdStore = createHoldStore({
  redis: {
    eval: redisAdapter.eval,
    mget: (keys: string[]) => redis.mget(keys),
    pttl: (key: string) => redis.pttl(key),
    keys: (pattern: string) => redis.keys(pattern),
  },
  ttlSeconds: env.HOLD_TTL_SECONDS,
  maxSeatsPerShowtime: env.HOLD_MAX_SEATS_PER_SHOWTIME,
});

const waitingRoomStore = createWaitingRoomStore({
  redis: {
    eval: redisAdapter.eval,
    zscore: (key: string, member: string) => redis.zscore(key, member),
  },
  activeLimit: env.WAITING_ROOM_ACTIVE_LIMIT,
  admitPerSecond: env.WAITING_ROOM_ADMIT_PER_SECOND,
  admissionSeconds: env.WAITING_ROOM_ADMISSION_SECONDS,
});
const waitingRoomService = createWaitingRoomService({
  repository: createWaitingRoomRepository(getDatabase()),
  store: waitingRoomStore,
  admitPerSecond: env.WAITING_ROOM_ADMIT_PER_SECOND,
});

const holdsService = createHoldsService({
  repository: createHoldsRepository(getDatabase(), getDatabase()),
  store: holdStore,
  admission: createRedisAdmissionChecker(waitingRoomStore),
  cacheStore,
});

function makeLimiter(name: string, limit: number, windowSeconds: number) {
  return createFixedWindowRateLimiter({ redis: redisAdapter, windowSeconds, limit, name, failClosed: true });
}
const holdIpLimiter = makeLimiter("hold:ip", env.RATE_LIMIT_HOLD_IP_PER_MIN, 60);
const holdUserLimiter = makeLimiter("hold:user", env.RATE_LIMIT_HOLD_USER_PER_MIN, 60);
const releaseIpLimiter = makeLimiter("release:ip", env.RATE_LIMIT_RELEASE_IP_PER_MIN, 60);
const releaseUserLimiter = makeLimiter("release:user", env.RATE_LIMIT_RELEASE_USER_PER_MIN, 60);
const checkoutIpLimiter = makeLimiter("checkout:ip", env.RATE_LIMIT_CHECKOUT_IP_PER_MIN, 60);
const checkoutUserLimiter = makeLimiter("checkout:user", env.RATE_LIMIT_CHECKOUT_USER_PER_MIN, 60);
const searchIpLimiter = makeLimiter("search:ip", env.RATE_LIMIT_SEARCH_IP_PER_MIN, 60);
const enterIpLimiter = makeLimiter("wr-enter:ip", env.RATE_LIMIT_WR_ENTER_IP_PER_MIN, 60);
const enterUserLimiter = makeLimiter("wr-enter:user", env.RATE_LIMIT_WR_ENTER_USER_PER_MIN, 60);

function ipOf(req: { ip?: string; socket: { remoteAddress?: string } }): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}
async function applyIpLimit(req: { ip?: string; socket: { remoteAddress?: string } }, res: { status: (code: number) => { json: (body: unknown) => unknown }; setHeader: (n: string, v: string) => unknown }, limiter: ReturnType<typeof makeLimiter>): Promise<boolean> {
  const result = await limiter(`ip:${hashRateLimitValue(ipOf(req))}`);
  if (result.blocked) { rateLimitResponse(res as never, result.retryAfterSeconds ?? 60, "RATE_LIMITED"); return true; }
  return false;
}
async function applyUserLimit(req: { user?: { id?: string } }, res: { status: (code: number) => { json: (body: unknown) => unknown }; setHeader: (n: string, v: string) => unknown }, limiter: ReturnType<typeof makeLimiter>): Promise<boolean> {
  const userId = req.user?.id;
  if (!userId) return false;
  const result = await limiter(`user:${hashRateLimitValue(userId)}`);
  if (result.blocked) { rateLimitResponse(res as never, result.retryAfterSeconds ?? 60, "RATE_LIMITED"); return true; }
  return false;
}

const routeRateLimit: RequestHandler = async (req, res, next) => {
  try {
    const isHold = req.method === "POST" && /^\/showtimes\/[^/]+\/holds$/.test(req.path);
    const isRelease = req.method === "DELETE" && /^\/showtimes\/[^/]+\/holds\/[^/]+$/.test(req.path);
    const isCheckout = req.method === "POST" && req.path === "/orders/checkout";
    const isEnter = req.method === "POST" && /^\/showtimes\/[^/]+\/waiting-room\/enter$/.test(req.path);
    const isSearch = req.method === "GET" && req.path === "/movies/search";
    if (isSearch) { if (await applyIpLimit(req, res, searchIpLimiter)) return; next(); return; }
    if (isHold) { if (await applyIpLimit(req, res, holdIpLimiter)) return; next(); return; }
    if (isRelease) { if (await applyIpLimit(req, res, releaseIpLimiter)) return; next(); return; }
    if (isCheckout) { if (await applyIpLimit(req, res, checkoutIpLimiter)) return; next(); return; }
    if (isEnter) { if (await applyIpLimit(req, res, enterIpLimiter)) return; next(); return; }
    next();
  } catch {
    res.status(503).json({ error: { code: "RATE_LIMIT_UNAVAILABLE", message: "Rate limiting is temporarily unavailable." } });
  }
};

function userRateLimitMiddleware(limiter: ReturnType<typeof makeLimiter>): RequestHandler {
  return async (req, res, next) => {
    try {
      if (await applyUserLimit(req as never, res, limiter)) return;
      next();
    } catch {
      res.status(503).json({ error: { code: "RATE_LIMIT_UNAVAILABLE", message: "Rate limiting is temporarily unavailable." } });
    }
  };
}

const rawMoviesRouter = createMoviesRouter(createMoviesService(tmdbService));
const rawHoldsRouter = createHoldsRouter(holdsService, authService, {
  holdUserLimit: userRateLimitMiddleware(holdUserLimiter),
  releaseUserLimit: userRateLimitMiddleware(releaseUserLimiter),
});
const rawWaitingRoomRouter = createWaitingRoomRouter(waitingRoomService, authService, {
  enterUserLimit: userRateLimitMiddleware(enterUserLimiter),
});

const paymentProvider =
  env.FLUTTERWAVE_SECRET_KEY !== undefined && env.FLUTTERWAVE_SECRET_HASH !== undefined
    ? createFlutterwaveProvider({
        secretKey: env.FLUTTERWAVE_SECRET_KEY,
        secretHash: env.FLUTTERWAVE_SECRET_HASH,
      })
    : undefined;

const paymentRepository = createPaymentRepository(getDatabase(), paymentLogs);
const paymentQueueRuntime =
  paymentProvider !== undefined
    ? createPaymentQueue({ redisUrl: env.REDIS_URL })
    : undefined;
const paymentQueue =
  paymentQueueRuntime !== undefined
    ? createPaymentQueueAdapter(paymentQueueRuntime)
    : undefined;
const refundQueueRuntime =
  paymentProvider !== undefined ? createRefundQueue({ redisUrl: env.REDIS_URL }) : undefined;
const refundQueue =
  refundQueueRuntime !== undefined ? createRefundQueueAdapter(refundQueueRuntime) : undefined;

const ordersQueueRuntime = createOrdersQueue({ redisUrl: env.REDIS_URL });
const ordersQueue = createOrdersQueueAdapter(ordersQueueRuntime);
void ordersQueue.scheduleExpirySweep().catch((error) => {
  logger.warn("expiry sweep schedule failed", { error: getErrorMessage(error) });
});

const ticketSigner = createTicketSigner({
  secret: env.TICKET_SIGNING_SECRET ?? "dev-only-ticket-secret-change-me-please-32-chars",
});
const ticketsService = createTicketsService({
  repository: createTicketsRepository(getDatabase()),
  signer: ticketSigner,
});
const adminService = createAdminService({
  repository: createAdminRepository(getDatabase(), paymentLogs),
  queue: refundQueue,
  holdStore,
  cacheStore: redis,
  paymentLogs,
});

const ordersService = createOrdersService({
  db: getDatabase(),
  repository: createOrdersRepository(getDatabase(), paymentLogs),
  idempotencyRepository: createIdempotencyRepository(),
  holdStore,
  ticketSigner,
  provider: paymentProvider,
  queue: ordersQueue,
  publicApiUrl: env.PUBLIC_API_URL,
  holdTtlSeconds: env.HOLD_TTL_SECONDS,
  currency: "USD",
  serviceFeePercent: env.SERVICE_FEE_PERCENT,
  serviceFeeMinCents: env.SERVICE_FEE_MIN_CENTS,
  paymentLogs,
});
const paymentsService =
  paymentProvider !== undefined && paymentQueue !== undefined
    ? createPaymentsService({
        provider: paymentProvider,
        queue: paymentQueue,
        repository: paymentRepository,
        paymentLogs,
        signatureRejectLimiter: createRedisFixedWindowLimiter(redisAdapter),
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
  paymentProvider !== undefined && refundQueue !== undefined && env.RUN_WORKER
    ? createPaymentWorker(
        { redisUrl: env.REDIS_URL },
        createPaymentsWebhookWorker({
          provider: paymentProvider,
          queue: refundQueue,
          repository: paymentRepository,
          holdStore,
          cacheStore,
          paymentLogs,
        }),
      )
    : undefined;

const refundWorkerRuntime =
  paymentProvider !== undefined && env.RUN_WORKER
    ? createRefundWorker(
        { redisUrl: env.REDIS_URL },
        createPaymentsRefundWorker({
          provider: paymentProvider,
          repository: paymentRepository,
          paymentLogs,
        }),
      )
    : undefined;

const ordersWorkerRuntime = env.RUN_WORKER
  ? createOrdersWorker(
      { redisUrl: env.REDIS_URL },
      createOrdersExpiryWorker({
        repository: createOrdersRepository(getDatabase(), paymentLogs),
        holdStore,
        paymentLogs,
      }),
    )
  : undefined;

const rawOrdersRouter = createOrdersRouter(ordersService, authService, {
  checkoutUserLimit: userRateLimitMiddleware(checkoutUserLimiter),
});

const app = createApp({
  checkDatabase,
  checkRedis: () => checkRedis(env.REDIS_URL),
  trustProxyHops: env.TRUST_PROXY_HOPS,
  overloadGuard: createOverloadGuard({ maxInflight: env.MAX_INFLIGHT_REQUESTS }),
  authRouter: createAuthRouter(authService, createRedisFixedWindowLimiter(redisAdapter)),
  moviesRouter: rawMoviesRouter,
  catalogueRouter: createCatalogueRouter(catalogueService),
  holdsRouter: rawHoldsRouter,
  waitingRoomRouter: rawWaitingRoomRouter,
  ordersRouter: rawOrdersRouter,
  ticketsRouter: createTicketsRouter(ticketsService, authService),
  adminRouter: createAdminRouter(adminService, authService),
  paymentsWebhookRouter,
  routeRateLimit,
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
    if (refundWorkerRuntime !== undefined) {
      await refundWorkerRuntime.close();
    }
  } catch (error) {
    logger.error("failed to close refund worker", {
      error: getErrorMessage(error),
    });
    exitCode = 1;
  }

  try {
    if (ordersWorkerRuntime !== undefined) {
      await ordersWorkerRuntime.close();
    }
  } catch (error) {
    logger.error("failed to close order expiry worker", {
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
    if (refundQueueRuntime !== undefined) {
      await refundQueueRuntime.close();
    }
  } catch (error) {
    logger.error("failed to close refund queue", {
      error: getErrorMessage(error),
    });
    exitCode = 1;
  }

  try {
    await ordersQueueRuntime.close();
  } catch (error) {
    logger.error("failed to close order expiry queue", {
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

