import { Router } from "express";

import { HttpError } from "../../lib/errors.js";
import { requireAdmin, requireAuth } from "../../middleware/auth.js";
import type { AuthService } from "../auth/service.js";
import { ticketListQuerySchema, ticketVerifyBodySchema } from "./schema.js";
import type { TicketsService } from "./service.js";

type RequestWithId = { requestId?: string };

export function createTicketsRouter(service: TicketsService, authService: AuthService): Router {
  const router = Router();

  router.get("/me/tickets", requireAuth(authService), async (req, res, next) => {
    try {
      if (req.user === undefined) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const parsed = ticketListQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
      }
      const result = await service.listForUser({
        userId: req.user.id,
        when: parsed.data.when,
        ...(parsed.data.cursor === undefined ? {} : { cursor: parsed.data.cursor }),
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/tickets/verify", requireAdmin(authService), async (req, res, next) => {
    try {
      const parsed = ticketVerifyBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
      }
      const result = await service.verifyTicket({
        token: parsed.data.token,
        requestId: (req as RequestWithId).requestId,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
