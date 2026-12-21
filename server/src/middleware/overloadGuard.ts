import type { NextFunction, Request, Response } from "express";

export interface OverloadGuardOptions {
  maxInflight: number;
  now?: () => number;
}

export function createOverloadGuard(options: OverloadGuardOptions) {
  let inflight = 0;

  const guard = function overloadGuard(req: Request, res: Response, next: NextFunction): void {
    if (req.method === "GET" && req.path === "/health") {
      next();
      return;
    }
    if (req.method === "POST" && req.path === "/webhooks/flutterwave") {
      next();
      return;
    }

    if (inflight >= options.maxInflight) {
      res.setHeader("Retry-After", "2");
      res.status(503).json({
        error: { code: "SERVER_BUSY", message: "Server is busy. Try again shortly." },
      });
      return;
    }

    inflight += 1;
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      inflight -= 1;
    };

    res.on("finish", release);
    res.on("close", release);
    next();
  };

  return Object.assign(guard, { inflightCount: () => inflight });
}
