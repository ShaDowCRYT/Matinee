// Copied from rota: server/src/app.ts (9eb0544). Changes: Phase 1 adds auth router wiring and health checks; Phase 5a adds webhook and orders router wiring; Phase 5b adds tickets and admin router wiring.
import { randomUUID } from "node:crypto";

import express, { type Express, type Request, type Router } from "express";

import { getErrorMessage } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { errorHandler } from "./middleware/errorHandler.js";

export type DatabaseCheck = () => Promise<void>;
export type RedisCheck = () => Promise<boolean>;

export interface AppDependencies {
  checkDatabase: DatabaseCheck;
  checkRedis: RedisCheck;
  trustProxyHops: number;
  authRouter?: Router;
  moviesRouter?: Router;
  catalogueRouter?: Router;
  holdsRouter?: Router;
  ordersRouter?: Router;
  ticketsRouter?: Router;
  adminRouter?: Router;
  paymentsWebhookRouter?: Router;
}

type RequestWithUser = Request & { user?: { id?: string }; requestId?: string };

async function runCheck(
  name: "database" | "redis",
  check: () => Promise<boolean>,
): Promise<boolean> {
  try {
    return await check();
  } catch (error) {
    logger.error(`${name} readiness check failed`, {
      error: getErrorMessage(error),
    });
    return false;
  }
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");
  if (deps.trustProxyHops > 0) {
    app.set("trust proxy", deps.trustProxyHops);
  }

  if (deps.paymentsWebhookRouter) {
    app.use("/webhooks/flutterwave", deps.paymentsWebhookRouter);
  }

  app.use(express.json({ limit: "10kb" }));

  app.use((req, res, next) => {
    const requestId = randomUUID();
    (req as RequestWithUser).requestId = requestId;
    res.setHeader("x-request-id", requestId);
    const startedAt = Date.now();

    res.on("finish", () => {
      logger.info("request completed", {
        requestId,
        userId: (req as RequestWithUser).user?.id ?? null,
        route: req.route?.path ?? req.path,
        durationMs: Date.now() - startedAt,
        status: res.statusCode,
      });
    });

    next();
  });

  app.get("/health", async (_req, res) => {
    const [databaseOk, redisOk] = await Promise.all([
      runCheck("database", async () => {
        await deps.checkDatabase();
        return true;
      }),
      runCheck("redis", deps.checkRedis),
    ]);

    const dependencies = {
      database: databaseOk ? "ok" : "unavailable",
      redis: redisOk ? "ok" : "unavailable",
    } as const;

    if (databaseOk && redisOk) {
      res.json({ status: "ok", ...dependencies });
      return;
    }

    res.status(503).json({ status: "error", ...dependencies });
  });

  if (deps.authRouter) {
    app.use(deps.authRouter);
  }
  if (deps.moviesRouter) {
    app.use(deps.moviesRouter);
  }
  if (deps.catalogueRouter) {
    app.use(deps.catalogueRouter);
  }
  if (deps.holdsRouter) {
    app.use(deps.holdsRouter);
  }
  if (deps.ordersRouter) {
    app.use(deps.ordersRouter);
  }
  if (deps.ticketsRouter) {
    app.use(deps.ticketsRouter);
  }
  if (deps.adminRouter) {
    app.use(deps.adminRouter);
  }

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
  });

  app.use(errorHandler);

  return app;
}
