import type { Database, TransactionClient } from "../../db/index.js";

export const PAYMENT_LOG_EVENTS = [
  "CHECKOUT_INITIATED",
  "CHECKOUT_PROVIDER_ERROR",
  "ORDER_CANCELLED_BY_USER",
  "ORDER_EXPIRED",
  "WEBHOOK_RECEIVED",
  "WEBHOOK_SIGNATURE_REJECTED",
  "WEBHOOK_DUPLICATE",
  "VERIFICATION_ATTEMPTED",
  "VERIFICATION_FAILED",
  "PAYMENT_CONFIRMED",
  "LATE_PAYMENT_HONOURED",
  "LATE_PAYMENT_REFUND_QUEUED",
  "PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED",
  "PAYMENT_NEEDS_REVIEW",
  "SHOWTIME_CANCELLED_REFUND_QUEUED",
  "REFUND_REQUESTED",
  "REFUND_ACCEPTED",
  "REFUND_REJECTED",
  "REFUND_STUCK",
] as const;

export type PaymentLogEvent = (typeof PAYMENT_LOG_EVENTS)[number];

export const PAYMENT_LOG_ACTOR_TYPES = ["user", "system", "provider", "admin"] as const;

export type PaymentLogActorType = (typeof PAYMENT_LOG_ACTOR_TYPES)[number];

export const PAYMENT_LOG_METADATA_KEYS = [
  "attempt",
  "httpStatus",
  "providerStatus",
  "providerMessageCode",
  "expectedAmountCents",
  "receivedAmountCents",
  "expectedCurrency",
  "receivedCurrency",
  "seatCount",
  "jobId",
  "refundId",
] as const;

export type PaymentLogMetadataKey = (typeof PAYMENT_LOG_METADATA_KEYS)[number];

export type PaymentLogMetadata = Partial<Record<PaymentLogMetadataKey, number | string | boolean>>;

export type PaymentLogExecutor = Database | TransactionClient;

export interface PaymentLogInput {
  orderId?: string | null;
  txRef?: string | null;
  provider?: string;
  providerTxId?: string | null;
  event: PaymentLogEvent;
  fromStatus?: string | null;
  toStatus?: string | null;
  amountCents?: number | null;
  currency?: string | null;
  reasonCode?: string | null;
  actorType: PaymentLogActorType;
  actorId?: string | null;
  requestId?: string | null;
  dedupeKey?: string | null;
  metadata?: Record<string, unknown>;
}

export interface PaymentLogInsertRecord {
  orderId: string | null;
  txRef: string | null;
  provider: string;
  providerTxId: string | null;
  event: PaymentLogEvent;
  fromStatus: string | null;
  toStatus: string | null;
  amountCents: number | null;
  currency: string | null;
  reasonCode: string | null;
  actorType: PaymentLogActorType;
  actorId: string | null;
  requestId: string | null;
  dedupeKey: string | null;
  metadata: PaymentLogMetadata;
  createdAt: Date;
}

export interface PaymentLogRow extends Omit<PaymentLogInsertRecord, "metadata"> {
  id: string;
  metadata: unknown;
  createdAt: Date;
}

export interface PaymentLogTimelineEntry {
  event: PaymentLogEvent;
  from: string | null;
  to: string | null;
  amountCents: number | null;
  currency: string | null;
  reasonCode: string | null;
  actorType: PaymentLogActorType;
  createdAt: string;
  metadata: PaymentLogMetadata;
}

export type PaymentLogWriteResult = "inserted" | "duplicate";

export interface PaymentLogRepository {
  insert(
    input: PaymentLogInsertRecord,
    executor?: PaymentLogExecutor,
  ): Promise<PaymentLogWriteResult>;
  listByOrder(orderId: string): Promise<PaymentLogRow[]>;
}

export interface PaymentLogService {
  write(
    input: PaymentLogInput,
    executor?: PaymentLogExecutor,
  ): Promise<PaymentLogWriteResult>;
  writeBestEffort(input: PaymentLogInput, executor?: PaymentLogExecutor): Promise<void>;
  getTimeline(orderId: string): Promise<PaymentLogTimelineEntry[]>;
}
