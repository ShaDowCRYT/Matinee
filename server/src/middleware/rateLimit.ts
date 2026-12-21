// Copied from rota: server/src/middleware/rateLimit.ts (9eb0544). Changes: Redis fixed-window limiter, signup/login limits, fail-closed webhook limit, route-aware traffic limits, and PTTL-based Retry-After remaining time.
import { createHash } from "node:crypto";

import type { Request, RequestHandler, Response } from "express";

import { getErrorMessage, HttpError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export interface RedisLike {
  eval(script: string, keys: readonly string[], args: readonly (string | number)[]): Promise<unknown>;
  zscore?(key: string, member: string): Promise<string | null>;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowSeconds: number): Promise<void>;
}

export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
  key: (req: Request) => string;
}

const consumeScript = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
local pttl = redis.call("PTTL", KEYS[1])
return {count, pttl}
`;

function retryAfterFromPttl(pttlMs: number, fallbackSeconds: number): number {
  return pttlMs > 0 ? Math.max(1, Math.ceil(pttlMs / 1000)) : fallbackSeconds;
}

export function createRedisFixedWindowLimiter(redis: RedisLike): RateLimiter {
  return {
    async consume(key, limit, windowSeconds) {
      let count: number;
      let retryAfterSeconds: number;
      try {
        const result = await redis.eval(consumeScript, [key], [windowSeconds]);
        const values = Array.isArray(result) ? result : [result, -1];
        count = Number(values[0]);
        retryAfterSeconds = retryAfterFromPttl(Number(values[1] ?? -1), windowSeconds);
      } catch (error) {
        logger.error("redis rate limit check failed", {
          error: getErrorMessage(error),
        });
        throw new HttpError(503, "Service unavailable", "RATE_LIMIT_UNAVAILABLE");
      }

      if (count > limit) {
        throw new HttpError(429, "Too many requests", "RATE_LIMITED", {
          "Retry-After": String(retryAfterSeconds),
        });
      }
    },
  };
}

export function rateLimit(
  limiter: RateLimiter,
  options: RateLimitOptions,
): RequestHandler {
  return async (req, _res, next) => {
    try {
      await limiter.consume(options.key(req), options.limit, options.windowSeconds);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function emailRateKey(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function requestIp(req: Request): string {
  return req.ip ?? "unknown";
}

function bodyEmail(req: Request): string {
  const body: unknown = req.body;
  return typeof body === "object" && body !== null && "email" in body && typeof body.email === "string"
    ? body.email
    : "";
}

export function signupRateLimit(limiter: RateLimiter): RequestHandler {
  return rateLimit(limiter, {
    limit: 5,
    windowSeconds: 3600,
    key: (req) => `rl:signup:ip:${requestIp(req)}`,
  });
}

export function loginIpRateLimit(limiter: RateLimiter): RequestHandler {
  return rateLimit(limiter, {
    limit: 10,
    windowSeconds: 900,
    key: (req) => `rl:login:ip:${requestIp(req)}`,
  });
}

export function loginEmailRateLimit(limiter: RateLimiter): RequestHandler {
  return rateLimit(limiter, {
    limit: 5,
    windowSeconds: 900,
    key: (req) => `rl:login:email:${emailRateKey(bodyEmail(req))}`,
  });
}

export function webhookRateLimit(limiter: RateLimiter): RequestHandler {
  return rateLimit(limiter, {
    limit: 120,
    windowSeconds: 900,
    key: (req) => `rl:webhook:ip:${requestIp(req)}`,
  });
}

export interface FixedWindowRateLimitOptions {
  redis: RedisLike;
  windowSeconds: number;
  limit: number;
  name: string;
  failClosed?: boolean;
}

export interface RouteRateLimitResult {
  blocked: boolean;
  blockedBy?: "ip" | "email";
  remainingIp?: number;
  remainingEmail?: number;
  retryAfterSeconds?: number;
  remaining?: number;
}

export function createFixedWindowRateLimiter(options: FixedWindowRateLimitOptions) {
  const failClosed = options.failClosed ?? true;

  return async function check(keySuffix: string): Promise<RouteRateLimitResult> {
    const key = `ratelimit:${options.name}:${keySuffix}`;
    try {
      const result = await options.redis.eval(consumeScript, [key], [options.windowSeconds]);
      const values = Array.isArray(result) ? result : [result, -1];
      const count = Number(values[0] ?? 0);
      const retryAfterSeconds = retryAfterFromPttl(Number(values[1] ?? -1), options.windowSeconds);
      return {
        blocked: count > options.limit,
        blockedBy: count > options.limit ? "ip" : undefined,
        remaining: Math.max(0, options.limit - count),
        retryAfterSeconds,
      };
    } catch (error) {
      if (!failClosed) {
        return { blocked: false };
      }
      logger.error("rate limit check failed", { error: getErrorMessage(error) });
      throw error;
    }
  };
}

export function hashRateLimitValue(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

export function rateLimitResponse(res: Response, retryAfterSeconds: number, code = "RATE_LIMITED"): void {
  res.setHeader("Retry-After", String(Math.max(1, retryAfterSeconds)));
  res.status(429).json({ error: { code, message: "Too many requests. Try again later." } });
}


