// Copied from rota: server/src/middleware/auth.ts (9eb0544). Changes: removed token-only variant naming kept same behavior; marks write for read-your-own-writes.
import type { RequestHandler } from "express";

import { runWithReadRouting } from "../db/readRouting.js";
import { isRecentWrite, markWrite } from "../db/readYourWrites.js";
import { HttpError } from "../lib/errors.js";
import type { AuthService } from "../modules/auth/service.js";
import type { AuthUser } from "../modules/auth/types.js";

const readMethods = new Set(["GET", "HEAD", "OPTIONS"]);

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

async function verifyBearer(
  service: AuthService,
  req: Parameters<RequestHandler>[0],
): Promise<string | undefined> {
  const header = req.header("authorization");
  if (header === undefined || !header.startsWith("Bearer ")) {
    return undefined;
  }
  const token = header.slice("Bearer ".length).trim();
  return token.length === 0 ? undefined : service.verifyAccessToken(token);
}

function continueWithReadRouting(
  req: Parameters<RequestHandler>[0],
  res: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
  user: AuthUser,
): void {
  const isWriteRequest = !readMethods.has(req.method);
  if (isWriteRequest) {
    const originalEnd = res.end.bind(res);
    let recorded = false;
    res.end = ((...args: unknown[]) => {
      if (!recorded && res.statusCode < 400) {
        recorded = true;
        void markWrite(user.id).finally(() => {
          (originalEnd as (...inner: unknown[]) => unknown)(...args);
        });
        return res;
      }
      return (originalEnd as (...inner: unknown[]) => unknown)(...args);
    }) as typeof res.end;
    runWithReadRouting(true, next);
    return;
  }

  void isRecentWrite(user.id).then(
    (forcePrimary) => runWithReadRouting(forcePrimary, next),
    (error: unknown) => next(error),
  );
}

export function requireAuth(service: AuthService): RequestHandler {
  return async (req, res, next) => {
    const userId = await verifyBearer(service, req);
    if (userId === undefined) {
      next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
      return;
    }

    const user = await service.loadUserById(userId);
    if (user === undefined) {
      next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
      return;
    }

    req.user = user;
    continueWithReadRouting(req, res, next, user);
  };
}

export function optionalAuth(service: AuthService): RequestHandler {
  return async (req, _res, next) => {
    try {
      const userId = await verifyBearer(service, req);
      if (userId === undefined) {
        next();
        return;
      }

      const user = await service.loadUserById(userId);
      if (user === undefined) {
        next();
        return;
      }

      req.user = user;
      continueWithReadRouting(req, _res, next, user);
    } catch (error) {
      next(error);
    }
  };
}

export function requireAdmin(service: AuthService): RequestHandler {
  const auth = requireAuth(service);
  return (req, res, next) => {
    auth(req, res, (error?: unknown) => {
      if (error !== undefined) {
        next(error);
        return;
      }
      const userId = req.user?.id;
      if (userId === undefined) {
        next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
        return;
      }
      // Load role from primary DB on every admin request (never trust token/client role).
      runWithReadRouting(true, () => {
        void service
          .loadUserById(userId)
          .then((fresh) => {
            if (fresh === undefined || fresh.role !== "admin") {
              next(new HttpError(403, "Forbidden", "FORBIDDEN"));
              return;
            }
            req.user = fresh;
            next();
          })
          .catch((err: unknown) => next(err));
      });
    });
  };
}

