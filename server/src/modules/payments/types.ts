import type { HoldStore } from "../holds/store.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import type { RateLimiter } from "../../middleware/rateLimit.js";
import type { CacheStore } from "../../lib/cache.js";
import type { PaymentProvider } from "../../providers/payments/types.js";
import type { PaymentQueue } from "../../jobs/paymentsQueueAdapter.js";
import type { RefundQueue } from "../../jobs/refundsQueueAdapter.js";

export interface WebhookEventRow {
  eventId: string;
  provider: string;
  payload: unknown;
  receivedAt: Date;
  processedAt: Date | null;
}

export interface PaymentOrder {
  id: string;
  userId: string;
  showtimeId: string;
  status:
    | "pending_payment"
    | "paid"
    | "failed"
    | "expired"
    | "refund_pending"
    | "refunded";
  totalCents: number;
  currency: string;
  providerTxId: string | null;
}

export type PaymentApplyStatus =
  | "applied"
  | "duplicate"
  | "conflict"
  | "mismatch"
  | "missing"
  | "ignored"
  | "late_honoured"
  | "late_refunded";

export interface PaymentApplyOutcome {
  status: PaymentApplyStatus;
  order?: PaymentOrder;
  seatIds: string[];
}

export type RefundOutcomeStatus = "refunded" | "duplicate" | "missing";

export interface RefundOutcome {
  status: RefundOutcomeStatus;
  order?: PaymentOrder;
}

export interface PaymentRepository {
  insertEvent(input: {
    eventId: string;
    payload: unknown;
  }): Promise<"inserted" | "duplicate">;
  findEvent(eventId: string): Promise<WebhookEventRow | undefined>;
  markEventProcessed(eventId: string): Promise<void>;
  findOrderById(orderId: string): Promise<PaymentOrder | undefined>;
  listOrderSeatIds(orderId: string): Promise<string[]>;
  listBookedSeatIds(showtimeId: string, seatIds: readonly string[]): Promise<string[]>;
  applyPaidOrder(input: {
    orderId: string;
    providerTxId: string;
    allowedStatus?: "pending_payment" | "expired";
    requestId?: string;
  }): Promise<PaymentApplyOutcome>;
  markOrderFailed(orderId: string): Promise<PaymentOrder | undefined>;
  markOrderRefundPending(input: {
    orderId: string;
    providerTxId: string;
    fromStatus?: "pending_payment" | "expired" | "failed";
    requestId?: string;
    reasonCode?: string;
  }): Promise<PaymentApplyOutcome>;
  markOrderRefunded(input: {
    orderId: string;
    providerRef: string;
    providerTxId: string;
    requestId?: string;
    reasonCode?: string;
  }): Promise<RefundOutcome>;
}

export interface PaymentsServiceDeps {
  provider: PaymentProvider;
  queue: PaymentQueue;
  repository: PaymentRepository;
  paymentLogs?: PaymentLogService;
  signatureRejectLimiter?: RateLimiter;
}

export interface WebhookReceipt {
  status: "queued" | "duplicate" | "ignored";
}

export interface PaymentsWorkerDeps {
  provider: PaymentProvider;
  queue: RefundQueue;
  repository: PaymentRepository;
  holdStore: HoldStore;
  cacheStore: CacheStore;
  paymentLogs?: PaymentLogService;
}
