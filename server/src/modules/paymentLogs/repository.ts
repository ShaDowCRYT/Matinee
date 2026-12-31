import { asc, eq } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { paymentLogs } from "../../db/schema.js";
import type {
  PaymentLogExecutor,
  PaymentLogInsertRecord,
  PaymentLogRepository,
  PaymentLogRow,
  PaymentLogWriteResult,
} from "./types.js";

export function createPaymentLogRepository(db: Database): PaymentLogRepository {
  return {
    async insert(
      input: PaymentLogInsertRecord,
      executor?: PaymentLogExecutor,
    ): Promise<PaymentLogWriteResult> {
      const target = executor ?? db;
      const rows = await target
        .insert(paymentLogs)
        .values({
          orderId: input.orderId,
          txRef: input.txRef,
          provider: input.provider,
          providerTxId: input.providerTxId,
          event: input.event,
          fromStatus: input.fromStatus,
          toStatus: input.toStatus,
          amountCents: input.amountCents,
          currency: input.currency,
          reasonCode: input.reasonCode,
          actorType: input.actorType,
          actorId: input.actorId,
          requestId: input.requestId,
          dedupeKey: input.dedupeKey,
          metadata: input.metadata,
          createdAt: input.createdAt,
        })
        .onConflictDoNothing()
        .returning({ id: paymentLogs.id });
      return rows.length > 0 ? "inserted" : "duplicate";
    },

    async listByOrder(orderId: string): Promise<PaymentLogRow[]> {
      const rows = await db
        .select()
        .from(paymentLogs)
        .where(eq(paymentLogs.orderId, orderId))
        .orderBy(asc(paymentLogs.createdAt), asc(paymentLogs.id));
      return rows.map((row) => ({
        id: row.id,
        orderId: row.orderId,
        txRef: row.txRef,
        provider: row.provider,
        providerTxId: row.providerTxId,
        event: row.event as PaymentLogRow["event"],
        fromStatus: row.fromStatus,
        toStatus: row.toStatus,
        amountCents: row.amountCents,
        currency: row.currency,
        reasonCode: row.reasonCode,
        actorType: row.actorType as PaymentLogRow["actorType"],
        actorId: row.actorId,
        requestId: row.requestId,
        dedupeKey: row.dedupeKey,
        metadata: row.metadata,
        createdAt: row.createdAt,
      }));
    },
  };
}
