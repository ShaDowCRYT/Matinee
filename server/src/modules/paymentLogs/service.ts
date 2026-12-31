import { getErrorMessage, isUniqueViolation } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import {
  PAYMENT_LOG_METADATA_KEYS,
  type PaymentLogInput,
  type PaymentLogMetadata,
  type PaymentLogMetadataKey,
  type PaymentLogRepository,
  type PaymentLogService,
  type PaymentLogTimelineEntry,
  type PaymentLogWriteResult,
  type PaymentLogExecutor,
} from "./types.js";

const ALLOWED_METADATA_KEYS = new Set<string>(PAYMENT_LOG_METADATA_KEYS);
const MAX_STRING_LENGTH = 200;

export interface PaymentLogServiceOptions {
  repository: PaymentLogRepository;
  now?: () => Date;
}

export function sanitizePaymentLogMetadata(raw: unknown): {
  metadata: PaymentLogMetadata;
  droppedCount: number;
} {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { metadata: {}, droppedCount: 0 };
  }

  const metadata: PaymentLogMetadata = {};
  let droppedCount = 0;

  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_METADATA_KEYS.has(key)) {
      droppedCount += 1;
      continue;
    }
    if (typeof value === "boolean") {
      metadata[key as PaymentLogMetadataKey] = value;
      continue;
    }
    if (typeof value === "number") {
      if (Number.isFinite(value)) {
        metadata[key as PaymentLogMetadataKey] = value;
      } else {
        droppedCount += 1;
      }
      continue;
    }
    if (typeof value === "string") {
      metadata[key as PaymentLogMetadataKey] = value.slice(0, MAX_STRING_LENGTH);
      continue;
    }
    droppedCount += 1;
  }

  return { metadata, droppedCount };
}

function uniqueConstraintOf(error: unknown): string | undefined {
  let current: unknown = error;
  const visited = new Set<unknown>();
  for (let depth = 0; depth < 5; depth += 1) {
    if (current === null || typeof current !== "object" || visited.has(current)) {
      return undefined;
    }
    visited.add(current);
    const record = current as { constraint?: unknown; cause?: unknown };
    if (typeof record.constraint === "string") {
      return record.constraint;
    }
    current = record.cause;
  }
  return undefined;
}

export function createPaymentLogService(options: PaymentLogServiceOptions): PaymentLogService {
  let lastWriteMs = 0;
  const now =
    options.now ??
    (() => {
      const next = Math.max(Date.now(), lastWriteMs + 1);
      lastWriteMs = next;
      return new Date(next);
    });

  async function write(
    input: PaymentLogInput,
    executor?: PaymentLogExecutor,
  ): Promise<PaymentLogWriteResult> {
    const { metadata, droppedCount } = sanitizePaymentLogMetadata(input.metadata ?? {});
    if (droppedCount > 0) {
      logger.warn("payment log metadata keys dropped", {
        event: input.event,
        droppedCount,
      });
    }

    try {
      return await options.repository.insert(
        {
          orderId: input.orderId ?? null,
          txRef: input.txRef ?? null,
          provider: input.provider ?? "flutterwave",
          providerTxId: input.providerTxId ?? null,
          event: input.event,
          fromStatus: input.fromStatus ?? null,
          toStatus: input.toStatus ?? null,
          amountCents: input.amountCents ?? null,
          currency: input.currency ?? null,
          reasonCode: input.reasonCode ?? null,
          actorType: input.actorType,
          actorId: input.actorId ?? null,
          requestId: input.requestId ?? null,
          dedupeKey: input.dedupeKey ?? null,
          metadata,
          createdAt: now(),
        },
        executor,
      );
    } catch (error) {
      if (
        isUniqueViolation(error) &&
        uniqueConstraintOf(error) === "payment_logs_dedupe_key_unique"
      ) {
        return "duplicate";
      }
      throw error;
    }
  }

  async function writeBestEffort(
    input: PaymentLogInput,
    executor?: PaymentLogExecutor,
  ): Promise<void> {
    try {
      await write(input, executor);
    } catch (error) {
      logger.error("payment log write failed", {
        event: input.event,
        orderId: input.orderId ?? null,
        error: getErrorMessage(error),
      });
    }
  }

  async function getTimeline(orderId: string): Promise<PaymentLogTimelineEntry[]> {
    const rows = await options.repository.listByOrder(orderId);
    return rows.map((row) => ({
      event: row.event,
      from: row.fromStatus,
      to: row.toStatus,
      amountCents: row.amountCents,
      currency: row.currency,
      reasonCode: row.reasonCode,
      actorType: row.actorType,
      createdAt: row.createdAt.toISOString(),
      metadata: sanitizePaymentLogMetadata(row.metadata).metadata,
    }));
  }

  return { write, writeBestEffort, getTimeline };
}
