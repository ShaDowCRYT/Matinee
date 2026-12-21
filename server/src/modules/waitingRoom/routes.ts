import { Router, type RequestHandler } from "express";

import { HttpError } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import type { AuthService } from "../auth/service.js";
import { showtimeIdParamSchema } from "./schema.js";
import type { WaitingRoomService } from "./service.js";

function parseOrBadRequest<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
  }
  return parsed.data;
}

export function createWaitingRoomRouter(
  service: WaitingRoomService,
  authService: AuthService,
  options?: { enterUserLimit?: RequestHandler },
): Router {
  const router = Router();
  const auth = requireAuth(authService);
  const passThrough: RequestHandler = (_req, _res, next) => next();

  router.post("/showtimes/:id/waiting-room/enter", auth, options?.enterUserLimit ?? passThrough, async (req, res, next) => {
    try {
      if (!req.user) throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      const showtimeId = parseOrBadRequest(showtimeIdParamSchema, req.params.id);
      res.json(await service.enter({ userId: req.user.id, showtimeId }));
    } catch (error) {
      next(error);
    }
  });

  router.get("/showtimes/:id/waiting-room/status", auth, async (req, res, next) => {
    try {
      if (!req.user) throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      const showtimeId = parseOrBadRequest(showtimeIdParamSchema, req.params.id);
      res.json(await service.status({ userId: req.user.id, showtimeId }));
    } catch (error) {
      next(error);
    }
  });

  router.post("/showtimes/:id/waiting-room/leave", auth, async (req, res, next) => {
    try {
      if (!req.user) throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      const showtimeId = parseOrBadRequest(showtimeIdParamSchema, req.params.id);
      await service.leave({ userId: req.user.id, showtimeId });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
