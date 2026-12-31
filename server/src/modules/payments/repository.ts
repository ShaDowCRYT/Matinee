import { and, eq, inArray, sql } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { runInTransaction } from "../../db/transaction.js";
import {
  bookings,
  ledgerEntries,
  orderSeats,
  orders,
  webhookEvents,
} from "../../db/schema.js";
import { isUniqueViolation } from "../../lib/errors.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import type {
  PaymentApplyOutcome,
  PaymentOrder,
  PaymentRepository,
  RefundOutcome,
  WebhookEventRow,
} from "./types.js";

function toEvent(row: typeof webhookEvents.$inferSelect): WebhookEventRow {
  return {
    eventId: row.eventId,
    provider: row.provider,
    payload: row.payload,
    receivedAt: row.receivedAt,
    processedAt: row.processedAt,
  };
}

function toOrder(row: typeof orders.$inferSelect): PaymentOrder {
  return {
    id: row.id,
    userId: row.userId,
    showtimeId: row.showtimeId,
    status: row.status,
    totalCents: row.totalCents,
    currency: row.currency,
    providerTxId: row.providerTxId,
  };
}

export function createPaymentRepository(
  db: Database,
  paymentLogs?: PaymentLogService,
): PaymentRepository {
  async function loadSeatIds(orderId: string): Promise<string[]> {
    const rows = await db
      .select({ seatId: orderSeats.seatId })
      .from(orderSeats)
      .where(eq(orderSeats.orderId, orderId));
    return rows.map((row) => row.seatId);
  }

  return {
    async insertEvent(input) {
      try {
        await db.insert(webhookEvents).values({
          eventId: input.eventId,
          provider: "flutterwave",
          payload: input.payload,
        });
        return "inserted";
      } catch (error) {
        if (isUniqueViolation(error)) {
          return "duplicate";
        }
        throw error;
      }
    },

    async findEvent(eventId) {
      const rows = await db
        .select()
        .from(webhookEvents)
        .where(eq(webhookEvents.eventId, eventId))
        .limit(1);
      const row = rows[0];
      return row === undefined ? undefined : toEvent(row);
    },

    async markEventProcessed(eventId) {
      await db
        .update(webhookEvents)
        .set({ processedAt: new Date() })
        .where(eq(webhookEvents.eventId, eventId));
    },

    async findOrderById(orderId) {
      const rows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      const row = rows[0];
      return row === undefined ? undefined : toOrder(row);
    },

    async listOrderSeatIds(orderId) {
      return loadSeatIds(orderId);
    },

    async listBookedSeatIds(showtimeId, seatIds) {
      if (seatIds.length === 0) {
        return [];
      }
      const rows = await db
        .select({ seatId: bookings.seatId })
        .from(bookings)
        .where(
          and(eq(bookings.showtimeId, showtimeId), inArray(bookings.seatId, [...seatIds])),
        );
      return rows.map((row) => row.seatId);
    },

    async applyPaidOrder(input) {
      const seatIds = await loadSeatIds(input.orderId);
      if (seatIds.length === 0) {
        return { status: "conflict", seatIds };
      }

      try {
        return await runInTransaction(db, async (tx) => {
          const updated = await tx
            .update(orders)
            .set({
              status: "paid",
              providerTxId: input.providerTxId,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(orders.id, input.orderId),
                eq(orders.status, input.allowedStatus ?? "pending_payment"),
              ),
            )
            .returning();
          const row = updated[0];
          if (row === undefined) {
            return { status: "duplicate", seatIds };
          }

          await tx.insert(bookings).values(
            seatIds.map((seatId) => ({
              orderId: input.orderId,
              showtimeId: row.showtimeId,
              seatId,
              userId: row.userId,
            })),
          );
          await tx.insert(ledgerEntries).values({
            orderId: input.orderId,
            type: "charge",
            amountCents: row.totalCents,
            currency: row.currency,
            providerRef: input.providerTxId,
            idempotencyRef: `${input.orderId}:charge`,
          });
          if (paymentLogs !== undefined) {
            const lateHonoured = input.allowedStatus === "expired";
            await paymentLogs.write(
              {
                orderId: input.orderId,
                txRef: input.orderId,
                providerTxId: input.providerTxId,
                event: lateHonoured ? "LATE_PAYMENT_HONOURED" : "PAYMENT_CONFIRMED",
                fromStatus: input.allowedStatus ?? "pending_payment",
                toStatus: "paid",
                amountCents: row.totalCents,
                currency: row.currency,
                reasonCode: lateHonoured ? "late_webhook_honoured" : "webhook_verified",
                actorType: "provider",
                requestId: input.requestId ?? null,
                dedupeKey: `${lateHonoured ? "late-payment-honoured" : "payment-confirmed"}:${input.orderId}`,
                metadata: { seatCount: seatIds.length },
              },
              tx,
            );
          }
          return { status: "applied", order: toOrder(row), seatIds };
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return { status: "conflict", seatIds };
        }
        throw error;
      }
    },

    async markOrderFailed(orderId) {
      const rows = await db
        .update(orders)
        .set({ status: "failed", updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.status, "pending_payment")))
        .returning();
      const row = rows[0];
      return row === undefined ? undefined : toOrder(row);
    },

    async markOrderRefundPending(input) {
      const seatIds = await loadSeatIds(input.orderId);
      try {
        return await runInTransaction(db, async (tx) => {
          const updated = await tx
            .update(orders)
            .set({
              status: "refund_pending",
              providerTxId: input.providerTxId,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(orders.id, input.orderId),
                inArray(orders.status, ["pending_payment", "expired", "failed"]),
              ),
            )
            .returning();
          const row = updated[0];
          if (row === undefined) {
            const existing = await tx
              .select()
              .from(orders)
              .where(eq(orders.id, input.orderId))
              .limit(1);
            const current = existing[0];
            return {
              status: current === undefined ? "missing" : "duplicate",
              order: current === undefined ? undefined : toOrder(current),
              seatIds,
            } satisfies PaymentApplyOutcome;
          }

          await tx
            .insert(ledgerEntries)
            .values({
              orderId: input.orderId,
              type: "charge",
              amountCents: row.totalCents,
              currency: row.currency,
              providerRef: input.providerTxId,
              idempotencyRef: `${input.orderId}:charge`,
            })
            .onConflictDoNothing({
              target: ledgerEntries.idempotencyRef,
              where: sql`${ledgerEntries.idempotencyRef} is not null`,
            });
          if (paymentLogs !== undefined) {
            const from = input.fromStatus ?? "pending_payment";
            const failedOrder = from === "failed";
            const reasonCode =
              input.reasonCode ??
              (failedOrder
                ? "late_payment_on_failed_order"
                : from === "expired"
                  ? "late_webhook_seat_taken"
                  : "booking_conflict_refund");
            await paymentLogs.write(
              {
                orderId: input.orderId,
                txRef: input.orderId,
                providerTxId: input.providerTxId,
                event: failedOrder
                  ? "PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED"
                  : "LATE_PAYMENT_REFUND_QUEUED",
                fromStatus: from,
                toStatus: "refund_pending",
                amountCents: row.totalCents,
                currency: row.currency,
                reasonCode,
                actorType: "provider",
                requestId: input.requestId ?? null,
                dedupeKey: `${
                  failedOrder
                    ? "payment-on-failed-order-refund-queued"
                    : "late-payment-refund-queued"
                }:${input.orderId}`,
                metadata: { seatCount: seatIds.length },
              },
              tx,
            );
          }
          return { status: "late_refunded", order: toOrder(row), seatIds };
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          const existing = await db
            .select()
            .from(orders)
            .where(eq(orders.id, input.orderId))
            .limit(1);
          const row = existing[0];
          return {
            status: row === undefined ? "missing" : "duplicate",
            order: row === undefined ? undefined : toOrder(row),
            seatIds,
          };
        }
        throw error;
      }
    },

    async markOrderRefunded(input) {
      try {
        return await runInTransaction(db, async (tx) => {
          const updated = await tx
            .update(orders)
            .set({ status: "refunded", updatedAt: new Date() })
            .where(and(eq(orders.id, input.orderId), eq(orders.status, "refund_pending")))
            .returning();
          const row = updated[0];
          if (row === undefined) {
            const existing = await tx
              .select()
              .from(orders)
              .where(eq(orders.id, input.orderId))
              .limit(1);
            const current = existing[0];
            return {
              status: current === undefined ? "missing" : "duplicate",
              order: current === undefined ? undefined : toOrder(current),
            } satisfies RefundOutcome;
          }

          await tx
            .insert(ledgerEntries)
            .values({
              orderId: input.orderId,
              type: "refund",
              amountCents: -row.totalCents,
              currency: row.currency,
              providerRef: input.providerRef,
              idempotencyRef: `${input.orderId}:refund`,
            })
            .onConflictDoNothing({
              target: ledgerEntries.idempotencyRef,
              where: sql`${ledgerEntries.idempotencyRef} is not null`,
            });
          if (paymentLogs !== undefined) {
            await paymentLogs.write(
              {
                orderId: input.orderId,
                txRef: input.orderId,
                providerTxId: input.providerTxId,
                event: "REFUND_ACCEPTED",
                fromStatus: "refund_pending",
                toStatus: "refunded",
                amountCents: row.totalCents,
                currency: row.currency,
                reasonCode: input.reasonCode ?? "refund_accepted",
                actorType: "system",
                requestId: input.requestId ?? null,
                dedupeKey: `refund-accepted:${input.orderId}`,
                metadata: { refundId: input.providerRef },
              },
              tx,
            );
          }
          return { status: "refunded", order: toOrder(row) };
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          const existing = await db
            .select()
            .from(orders)
            .where(eq(orders.id, input.orderId))
            .limit(1);
          const row = existing[0];
          return {
            status: row === undefined ? "missing" : "duplicate",
            order: row === undefined ? undefined : toOrder(row),
          };
        }
        throw error;
      }
    },
  };
}
