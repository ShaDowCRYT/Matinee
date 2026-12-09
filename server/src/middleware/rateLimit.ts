// Copied from rota: server/src/middleware/rateLimit.ts (9eb0544). Changes: kept Redis fixed-window limiter and signup/login limits only; fail-closed 503 code; fixed eval call to ioredis shape (script,numkeys,...args) and typed RedisLike to match real client.
import { createHash } from "node:crypto";

import type { Request, RequestHandler } from "express";

import { getErrorMessage, HttpError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export interface RedisLike {
  eval(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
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
return count
`;

export function createRedisFixedWindowLimiter(redis: RedisLike): RateLimiter {
  return {
    async consume(key, limit, windowSeconds) {
      let count: number;
      try {
        const result = await redis.eval(consumeScript, 1, key, windowSeconds);
        count = Number(result);
      } catch (error) {
        logger.error("redis rate limit check failed", {
          error: getErrorMessage(error),
        });
        // Fail closed: do not allow auth traffic when limiter storage is unavailable.
        throw new HttpError(503, "Service unavailable", "RATE_LIMIT_UNAVAILABLE");
      }

      if (count > limit) {
        throw new HttpError(429, "Too many requests", "RATE_LIMITED", {
          "Retry-After": String(windowSeconds),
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

