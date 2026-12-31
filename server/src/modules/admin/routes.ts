import { Router } from "express";

import { HttpError } from "../../lib/errors.js";
import { requireAdmin } from "../../middleware/auth.js";
import type { AuthService } from "../auth/service.js";
import { orderIdParamSchema, showtimeIdParamSchema } from "./schema.js";
import type { AdminService } from "./service.js";

type RequestWithId = { requestId?: string };

export function createAdminRouter(service: AdminService, authService: AuthService): Router {
  const router = Router();

  router.post("/admin/showtimes/:id/cancel", requireAdmin(authService), async (req, res, next) => {
    try {
      if (!req.user) {
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }
      const parsed = showtimeIdParamSchema.safeParse(req.params.id);
      if (!parsed.success) {
        throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
      }
      const result = await service.cancelShowtime({
        showtimeId: parsed.data,
        adminUserId: req.user.id,
        requestId: (req as RequestWithId).requestId,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get(
    "/admin/orders/:id/payment-log",
    requireAdmin(authService),
    async (req, res, next) => {
      try {
        if (!req.user) {
          throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
        }
        const parsed = orderIdParamSchema.safeParse(req.params.id);
        if (!parsed.success) {
          throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
        }
        const result = await service.getOrderPaymentLog(parsed.data);
        res.json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
