import { and, eq } from "drizzle-orm";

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
import type {
  PaymentOrder,
  PaymentRepository,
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

export function createPaymentRepository(db: Database): PaymentRepository {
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
            .where(and(eq(orders.id, input.orderId), eq(orders.status, "pending_payment")))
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
  };
}
