import { and, eq, inArray, isNotNull } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { runInTransaction } from "../../db/transaction.js";
import { movies, orderSeats, orders, screens, showtimes } from "../../db/schema.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import type {
  AdminRepository,
  CancellationLogContext,
  FailedOrder,
  RefundableOrder,
  ShowtimeCancellationResult,
} from "./types.js";

export function createAdminRepository(
  db: Database,
  paymentLogs?: PaymentLogService,
): AdminRepository {
  return {
    async cancelShowtime(showtimeId: string, context?: CancellationLogContext) {
      return runInTransaction(db, async (tx) => {
        const existing = await tx
          .select({
            id: showtimes.id,
            screenId: showtimes.screenId,
            movieId: showtimes.movieId,
            startsAt: showtimes.startsAt,
          })
          .from(showtimes)
          .where(eq(showtimes.id, showtimeId))
          .limit(1);
        const showtime = existing[0];
        if (showtime === undefined) {
          return undefined;
        }

        const screenRows = await tx
          .select({ cinemaId: screens.cinemaId })
          .from(screens)
          .where(eq(screens.id, showtime.screenId))
          .limit(1);
        const movieRows = await tx
          .select({ tmdbId: movies.tmdbId })
          .from(movies)
          .where(eq(movies.id, showtime.movieId))
          .limit(1);
        const cinemaId = screenRows[0]?.cinemaId;
        const tmdbId = movieRows[0]?.tmdbId;
        if (cinemaId === undefined || tmdbId === undefined) {
          return undefined;
        }

        const cancelled = await tx
          .update(showtimes)
          .set({ status: "cancelled" })
          .where(and(eq(showtimes.id, showtimeId), eq(showtimes.status, "scheduled")))
          .returning({ id: showtimes.id });
        const newlyCancelled = cancelled.length > 0;

        if (newlyCancelled) {
          const paidRows = await tx
            .select({
              orderId: orders.id,
              userId: orders.userId,
              providerTxId: orders.providerTxId,
              amountCents: orders.totalCents,
              currency: orders.currency,
            })
            .from(orders)
            .where(
              and(
                eq(orders.showtimeId, showtimeId),
                eq(orders.status, "paid"),
                isNotNull(orders.providerTxId),
              ),
            );
          await tx
            .update(orders)
            .set({ status: "refund_pending", updatedAt: new Date() })
            .where(
              and(
                eq(orders.showtimeId, showtimeId),
                eq(orders.status, "paid"),
                isNotNull(orders.providerTxId),
              ),
            );
          if (paymentLogs !== undefined) {
            for (const order of paidRows) {
              await paymentLogs.write(
                {
                  orderId: order.orderId,
                  txRef: order.orderId,
                  providerTxId: order.providerTxId,
                  event: "SHOWTIME_CANCELLED_REFUND_QUEUED",
                  fromStatus: "paid",
                  toStatus: "refund_pending",
                  amountCents: order.amountCents,
                  currency: order.currency,
                  reasonCode: "showtime_cancelled",
                  actorType: "admin",
                  actorId: context?.adminUserId ?? null,
                  requestId: context?.requestId ?? null,
                  dedupeKey: `showtime-cancelled-refund-queued:${order.orderId}`,
                },
                tx,
              );
            }
          }

          await tx
            .update(orders)
            .set({ status: "failed", updatedAt: new Date() })
            .where(
              and(eq(orders.showtimeId, showtimeId), eq(orders.status, "pending_payment")),
            );
        }

        const refundableRows = await tx
          .select({
            orderId: orders.id,
            userId: orders.userId,
            providerTxId: orders.providerTxId,
            amountCents: orders.totalCents,
            currency: orders.currency,
          })
          .from(orders)
          .where(
            and(
              eq(orders.showtimeId, showtimeId),
              eq(orders.status, "refund_pending"),
              isNotNull(orders.providerTxId),
            ),
          );

        const failedRows = await tx
          .select({
            orderId: orders.id,
            userId: orders.userId,
          })
          .from(orders)
          .where(and(eq(orders.showtimeId, showtimeId), eq(orders.status, "failed")));

        const failedOrderIds = failedRows.map((row) => row.orderId);
        const seatRows =
          failedOrderIds.length === 0
            ? []
            : await tx
                .select({ orderId: orderSeats.orderId, seatId: orderSeats.seatId })
                .from(orderSeats)
                .where(inArray(orderSeats.orderId, failedOrderIds));
        const seatIdsByOrder = new Map<string, string[]>();
        for (const row of seatRows) {
          const existingSeats = seatIdsByOrder.get(row.orderId);
          if (existingSeats) {
            existingSeats.push(row.seatId);
          } else {
            seatIdsByOrder.set(row.orderId, [row.seatId]);
          }
        }

        const refundableOrders: RefundableOrder[] = [];
        for (const row of refundableRows) {
          if (row.providerTxId === null) {
            continue;
          }
          refundableOrders.push({
            orderId: row.orderId,
            userId: row.userId,
            providerTxId: row.providerTxId,
            amountCents: row.amountCents,
            currency: row.currency,
          });
        }

        const failedOrders: FailedOrder[] = failedRows.map((row) => ({
          orderId: row.orderId,
          userId: row.userId,
          seatIds: seatIdsByOrder.get(row.orderId) ?? [],
        }));

        return {
          showtimeId,
          newlyCancelled,
          screenId: showtime.screenId,
          tmdbId,
          cinemaId,
          startsAt: showtime.startsAt,
          refundableOrders,
          failedOrders,
        } satisfies ShowtimeCancellationResult;
      });
    },

    async orderExists(orderId: string): Promise<boolean> {
      const rows = await db
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      return rows.length > 0;
    },
  };
}
