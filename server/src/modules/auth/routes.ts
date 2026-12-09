import { Router } from "express";

import { HttpError } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  loginEmailRateLimit,
  loginIpRateLimit,
  signupRateLimit,
  type RateLimiter,
} from "../../middleware/rateLimit.js";
import { credentialsSchema, refreshTokenSchema } from "./schema.js";
import type { AuthService } from "./service.js";

export function createAuthRouter(
  service: AuthService,
  limiter: RateLimiter,
): Router {
  const router = Router();

  router.post("/auth/signup", signupRateLimit(limiter), async (req, res, next) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new HttpError(400, "Invalid request", "INVALID_REQUEST"));
      return;
    }
    try {
      res.status(201).json(await service.signup(parsed.data.email, parsed.data.password));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/auth/login",
    loginIpRateLimit(limiter),
    loginEmailRateLimit(limiter),
    async (req, res, next) => {
      const parsed = credentialsSchema.safeParse(req.body);
      if (!parsed.success) {
        next(new HttpError(400, "Invalid request", "INVALID_REQUEST"));
        return;
      }
      try {
        res.json(await service.login(parsed.data.email, parsed.data.password));
      } catch (error) {
        next(error);
      }
    },
  );

  router.post("/auth/refresh", async (req, res, next) => {
    const parsed = refreshTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new HttpError(400, "Invalid request", "INVALID_REQUEST"));
      return;
    }
    try {
      res.json(await service.refresh(parsed.data.refreshToken));
    } catch (error) {
      next(error);
    }
  });

  router.post("/auth/logout", async (req, res, next) => {
    const parsed = refreshTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new HttpError(400, "Invalid request", "INVALID_REQUEST"));
      return;
    }
    try {
      await service.logout(parsed.data.refreshToken);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.post("/auth/logout-all", requireAuth(service), async (req, res, next) => {
    if (req.user === undefined) {
      next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
      return;
    }
    try {
      await service.logoutAll(req.user.id);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.get("/me", requireAuth(service), (req, res, next) => {
    if (req.user === undefined) {
      next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
      return;
    }
    res.json({ id: req.user.id, email: req.user.email, role: req.user.role });
  });

  return router;
}
