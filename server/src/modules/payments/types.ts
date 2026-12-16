import type { HoldStore } from "../holds/store.js";
import type { CacheStore } from "../../lib/cache.js";
import type { PaymentProvider } from "../../providers/payments/types.js";
import type { PaymentQueue } from "../../jobs/paymentsQueueAdapter.js";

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
  | "ignored";

export interface PaymentApplyOutcome {
  status: PaymentApplyStatus;
  order?: PaymentOrder;
  seatIds: string[];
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
  applyPaidOrder(input: {
    orderId: string;
    providerTxId: string;
  }): Promise<PaymentApplyOutcome>;
  markOrderFailed(orderId: string): Promise<PaymentOrder | undefined>;
}

export interface PaymentsServiceDeps {
  provider: PaymentProvider;
  queue: PaymentQueue;
  repository: PaymentRepository;
}

export interface WebhookReceipt {
  status: "queued" | "duplicate" | "ignored";
}

export interface PaymentsWorkerDeps {
  provider: PaymentProvider;
  repository: PaymentRepository;
  holdStore: HoldStore;
  cacheStore: CacheStore;
}
