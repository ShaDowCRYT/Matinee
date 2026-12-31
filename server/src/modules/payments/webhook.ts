// Copied from rota: server/src/modules/billing/webhook.ts (9eb0544). Changes: Matinee service/repository, Zod validation, stable 503 codes, event_id in webhook_events.
import express, { Router, type Request } from "express";

import type { RateLimiter } from "../../middleware/rateLimit.js";
import { webhookRateLimit } from "../../middleware/rateLimit.js";
import type { PaymentsService } from "./service.js";

export interface PaymentsWebhookDeps {
  service: PaymentsService;
  limiter: RateLimiter;
}

export function createPaymentsWebhookRouter(deps: PaymentsWebhookDeps): Router {
  const router = Router();

  router.post(
    "/",
    webhookRateLimit(deps.limiter),
    express.raw({ type: "*/*", limit: "64kb" }),
    async (req, res, next) => {
      try {
        const raw = Buffer.isBuffer(req.body)
          ? req.body.toString("utf8")
          : String(req.body ?? "");
        const result = await deps.service.receiveWebhook(raw, req.headers, {
          ip: req.ip ?? req.socket.remoteAddress,
          requestId: (req as Request & { requestId?: string }).requestId,
        });
        res.status(200).json({ status: result.status });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
