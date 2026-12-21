import { Router, type RequestHandler } from "express";

import { HttpError } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import type { AuthService } from "../auth/service.js";
import {
  checkoutBodySchema,
  idempotencyKeyHeaderSchema,
  orderIdParamSchema,
} from "./schema.js";
import type { OrdersService } from "./service.js";

type RequestWithId = { requestId?: string };

function parseOrBadRequest<T>(
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false } },
  value: unknown,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
  }
  return parsed.data;
}

export function createOrdersRouter(service: OrdersService, authService: AuthService, options?: { checkoutUserLimit?: RequestHandler }): Router {
  const router = Router();

  router.get("/payments/return", (req, res) => {
    const txRef = typeof req.query.tx_ref === "string" ? req.query.tx_ref : "";
    const transactionId = typeof req.query.transaction_id === "string" ? req.query.transaction_id : "";
    res.type("html").send(`<!doctype html><html><body><h1>Payment received. Return to Matinee to see your ticket.</h1><p>tx_ref: ${txRef}</p><p>transaction_id: ${transactionId}</p></body></html>`);
  });

  router.post("/orders/checkout", requireAuth(authService), options?.checkoutUserLimit ?? ((_req, _res, next) => next()), async (req, res, next) => {
    try {
      if (req.user === undefined) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const idempotencyKey = req.header("idempotency-key");
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0) {
        throw new HttpError(400, "Idempotency-Key header is required", "IDEMPOTENCY_KEY_REQUIRED");
      }
      const validIdempotencyKey = parseOrBadRequest(idempotencyKeyHeaderSchema, idempotencyKey);
      const body = parseOrBadRequest(checkoutBodySchema, req.body);
      const result = await service.checkout({
        userId: req.user.id,
        email: req.user.email,
        showtimeId: body.showtimeId,
        seatIds: body.seatIds,
        idempotencyKey: validIdempotencyKey,
        requestId: (req as RequestWithId).requestId,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/orders/:id", requireAuth(authService), async (req, res, next) => {
    try {
      if (req.user === undefined) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const orderId = parseOrBadRequest(orderIdParamSchema, req.params.id);
      const order = await service.getOrder({ userId: req.user.id, orderId });
      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  router.post("/orders/:id/cancel", requireAuth(authService), async (req, res, next) => {
    try {
      if (req.user === undefined) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const orderId = parseOrBadRequest(orderIdParamSchema, req.params.id);
      const order = await service.cancelOrder({
        userId: req.user.id,
        orderId,
        requestId: (req as RequestWithId).requestId,
      });
      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

