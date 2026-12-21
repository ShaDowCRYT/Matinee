import { Router } from "express";

import { HttpError } from "../../lib/errors.js";
import { optionalAuth, requireAuth } from "../../middleware/auth.js";
import type { AuthService } from "../auth/service.js";
import { holdBodySchema, seatIdParamSchema, showtimeIdParamSchema } from "./schema.js";
import type { HoldsService } from "./service.js";
import type { RequestHandler } from "express";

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

export function createHoldsRouter(
  service: HoldsService,
  authService: AuthService,
  options?: { holdUserLimit?: RequestHandler; releaseUserLimit?: RequestHandler },
): Router {
  const router = Router();
  const auth = requireAuth(authService);
  const maybeAuth = optionalAuth(authService);

  router.post("/showtimes/:id/holds", auth, options?.holdUserLimit ?? ((_r,_s,n)=>n()), async (req, res, next) => {
    try {
      if (!req.user) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const showtimeId = parseOrBadRequest(showtimeIdParamSchema, req.params.id);
      const body = parseOrBadRequest(holdBodySchema, req.body);
      const result = await service.createHold({
        userId: req.user.id,
        showtimeId,
        seatId: body.seatId,
        requestId: (req as RequestWithId).requestId,
      });
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/showtimes/:id/holds/:seatId", auth, options?.releaseUserLimit ?? ((_r,_s,n)=>n()), async (req, res, next) => {
    try {
      if (!req.user) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const showtimeId = parseOrBadRequest(showtimeIdParamSchema, req.params.id);
      const seatId = parseOrBadRequest(seatIdParamSchema, req.params.seatId);
      await service.releaseHold({
        userId: req.user.id,
        showtimeId,
        seatId,
        requestId: (req as RequestWithId).requestId,
      });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.get("/showtimes/:id/availability", maybeAuth, async (req, res, next) => {
    try {
      const showtimeId = parseOrBadRequest(showtimeIdParamSchema, req.params.id);
      const availability = await service.getAvailability({
        showtimeId,
        userId: req.user?.id,
        requestId: (req as RequestWithId).requestId,
      });
      res.json(availability);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

