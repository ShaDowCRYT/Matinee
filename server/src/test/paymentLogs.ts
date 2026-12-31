import { randomUUID } from "node:crypto";

import { HttpError } from "../lib/errors.js";
import { createPaymentLogService } from "../modules/paymentLogs/service.js";
import type {
  PaymentLogExecutor,
  PaymentLogInsertRecord,
  PaymentLogRepository,
  PaymentLogRow,
  PaymentLogService,
  PaymentLogWriteResult,
} from "../modules/paymentLogs/types.js";

export class MemoryPaymentLogRepository implements PaymentLogRepository {
  readonly rows: PaymentLogRow[] = [];
  readonly executors: Array<PaymentLogExecutor | undefined> = [];
  private readonly dedupeKeys = new Map<string, PaymentLogRow>();
  failError?: Error;
  throwRealShapeDedupe = false;

  async insert(
    input: PaymentLogInsertRecord,
    executor?: PaymentLogExecutor,
  ): Promise<PaymentLogWriteResult> {
    this.executors.push(executor);
    if (this.failError !== undefined) {
      throw this.failError;
    }
    if (input.dedupeKey !== null) {
      const existing = this.dedupeKeys.get(input.dedupeKey);
      if (existing !== undefined) {
        if (this.throwRealShapeDedupe) {
          const error = new Error("duplicate key value violates unique constraint") as Error & {
            cause: unknown;
          };
          error.cause = {
            name: "error",
            code: "23505",
            constraint: "payment_logs_dedupe_key_unique",
            table: "payment_logs",
            severity: "ERROR",
            schema: "public",
          };
          throw error;
        }
        return "duplicate";
      }
    }
    const row: PaymentLogRow = {
      ...input,
      id: randomUUID(),
    };
    this.rows.push(row);
    if (row.dedupeKey !== null) {
      this.dedupeKeys.set(row.dedupeKey, row);
    }
    return "inserted";
  }

  async listByOrder(orderId: string): Promise<PaymentLogRow[]> {
    return this.rows
      .filter((row) => row.orderId === orderId)
      .sort((left, right) => {
        const time = left.createdAt.getTime() - right.createdAt.getTime();
        return time !== 0 ? time : left.id.localeCompare(right.id);
      });
  }
}

export function createTestPaymentLogs(options: {
  now?: () => Date;
  repository?: MemoryPaymentLogRepository;
} = {}): {
  repository: MemoryPaymentLogRepository;
  service: PaymentLogService;
} {
  const repository = options.repository ?? new MemoryPaymentLogRepository();
  const service = createPaymentLogService({
    repository,
    now: options.now ?? (() => new Date("2026-12-31T09:00:00.000Z")),
  });
  return { repository, service };
}

export interface FakeRateLimiter {
  consume(key: string, limit: number, windowSeconds: number): Promise<void>;
  keys: Array<{ key: string; limit: number; windowSeconds: number }>;
}

export function createFakeRateLimiter(): FakeRateLimiter {
  const counts = new Map<string, number>();
  const keys: Array<{ key: string; limit: number; windowSeconds: number }> = [];
  return {
    keys,
    async consume(key, limit) {
      keys.push({ key, limit, windowSeconds: 60 });
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      if (next > limit) {
        throw new HttpError(429, "Too many requests", "RATE_LIMITED", {
          "Retry-After": "60",
        });
      }
    },
  };
}
