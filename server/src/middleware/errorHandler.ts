// Copied from rota: server/src/middleware/errorHandler.ts (9eb0544). Changes: every error body now carries a stable `code` (AGENTS.md section 5).
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

import {
  getErrorMessage,
  HttpError,
  isMalformedJson,
  isPayloadTooLarge,
} from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    for (const [name, value] of Object.entries(error.headers)) {
      res.setHeader(name, value);
    }
    const body: Record<string, unknown> = { error: error.message, code: error.code };
    if (error.details !== undefined) {
      body.details = error.details;
    }
    res.status(error.status).json(body);
    return;
  }

  if (
    error instanceof ZodError ||
    isPayloadTooLarge(error) ||
    isMalformedJson(error)
  ) {
    res.status(400).json({ error: "Invalid request", code: "INVALID_REQUEST" });
    return;
  }

  logger.error("unhandled request error", {
    method: req.method,
    path: req.path,
    error: getErrorMessage(error),
  });

  res.status(500).json({ status: "error", code: "INTERNAL_ERROR" });
}
