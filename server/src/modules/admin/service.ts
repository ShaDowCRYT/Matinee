import type { RefundQueue } from "../../jobs/refundsQueueAdapter.js";
import { cinemaShowtimesCacheKey, movieShowtimesCacheKey } from "../catalogue/cacheKeys.js";
import { soldSeatsCacheKey } from "../holds/availability.js";
import { formatLagosDate } from "../catalogue/dates.js";
import { deleteCacheKey, type CacheStore } from "../../lib/cache.js";
import { getErrorMessage, HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { HoldStore } from "../holds/store.js";
import type { PaymentLogService, PaymentLogTimelineEntry } from "../paymentLogs/types.js";
import { logOrderStateChange } from "../orders/state.js";
import type { AdminRepository, CancellationResponse } from "./types.js";

const SHOWTIME_DAYS = 7;

export interface AdminServiceOptions {
  repository: AdminRepository;
  queue?: RefundQueue;
  holdStore: Pick<HoldStore, "release"> & { deleteShowtimeHolds?: (showtimeId: string) => Promise<number> };
  cacheStore?: CacheStore;
  paymentLogs?: PaymentLogService;
}

function showtimeDateKeys(startsAt: Date): string[] {
  const date = formatLagosDate(startsAt);
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return [date];
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  const keys = new Set<string>();
  for (let offset = 0; offset < SHOWTIME_DAYS; offset += 1) {
    const from = new Date(utc);
    from.setUTCDate(utc.getUTCDate() - offset);
    const y = from.getUTCFullYear();
    const m = String(from.getUTCMonth() + 1).padStart(2, "0");
    const d = String(from.getUTCDate()).padStart(2, "0");
    keys.add(`${y}-${m}-${d}`);
  }
  return [...keys];
}

export function createAdminService(options: AdminServiceOptions) {
  return {
    async cancelShowtime(input: {
      showtimeId: string;
      adminUserId: string;
      requestId?: string;
    }): Promise<CancellationResponse> {
      const queue = options.queue;
      if (queue === undefined) {
        throw new HttpError(503, "Refunds not available", "PAYMENT_PROVIDER_UNAVAILABLE");
      }

      const result = await options.repository.cancelShowtime(input.showtimeId, {
        adminUserId: input.adminUserId,
        requestId: input.requestId,
      });
      if (result === undefined) {
        throw new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND");
      }

      for (const order of result.refundableOrders) {
        try {
          await queue.enqueueRefund({
            kind: "refund-order",
            orderId: order.orderId,
            providerTxId: order.providerTxId,
            amountCents: order.amountCents,
            currency: order.currency,
            reason: "showtime_cancelled",
          });
        } catch (error) {
          logger.error("showtime cancellation refund enqueue failed", {
            showtimeId: input.showtimeId,
            orderId: order.orderId,
            requestId: input.requestId ?? null,
            error: getErrorMessage(error),
          });
          throw new HttpError(503, "Refund queue unavailable", "REFUND_QUEUE_UNAVAILABLE");
        }

        logOrderStateChange({
          orderId: order.orderId,
          userId: order.userId,
          from: result.newlyCancelled ? "paid" : "refund_pending",
          to: "refund_pending",
          reason: "showtime_cancelled",
          requestId: input.requestId,
        });
      }

      for (const order of result.failedOrders) {
        for (const seatId of order.seatIds) {
          try {
            const release = await options.holdStore.release(result.showtimeId, seatId, order.userId);
            logger.info("hold outcome", {
              outcome: release === "RELEASED" ? "RELEASED" : "NOT_OWNER",
              userId: order.userId,
              showtimeId: result.showtimeId,
              seatIds: [seatId],
              orderId: order.orderId,
              requestId: input.requestId ?? null,
            });
          } catch (error) {
            logger.warn("hold release after showtime cancellation failed", {
              showtimeId: result.showtimeId,
              orderId: order.orderId,
              seatId,
              error: getErrorMessage(error),
            });
          }
        }
        if (result.newlyCancelled) {
          logOrderStateChange({
            orderId: order.orderId,
            userId: order.userId,
            from: "pending_payment",
            to: "failed",
            reason: "showtime_cancelled",
            requestId: input.requestId,
          });
        }
      }

      if (result.newlyCancelled && options.holdStore.deleteShowtimeHolds !== undefined) {
        try {
          const deleted = await options.holdStore.deleteShowtimeHolds(result.showtimeId);
          logger.info("showtime holds deleted", {
            showtimeId: result.showtimeId,
            deletedCount: deleted,
            requestId: input.requestId ?? null,
          });
        } catch (error) {
          logger.warn("showtime hold cleanup failed", {
            showtimeId: result.showtimeId,
            error: getErrorMessage(error),
          });
        }
      }

      if (result.newlyCancelled && options.cacheStore !== undefined) {
        const date = formatLagosDate(result.startsAt);
        const keys = [
          soldSeatsCacheKey(result.showtimeId),
          cinemaShowtimesCacheKey(result.cinemaId, date),
          ...showtimeDateKeys(result.startsAt).map((from) => movieShowtimesCacheKey(result.tmdbId, from, SHOWTIME_DAYS)),
        ];
        for (const key of keys) {
          await deleteCacheKey(options.cacheStore, key);
        }
      }

      logger.info("showtime cancellation admin action", {
        adminUserId: input.adminUserId,
        showtimeId: input.showtimeId,
        newlyCancelled: result.newlyCancelled,
        refundableOrderCount: result.refundableOrders.length,
        failedOrderCount: result.failedOrders.length,
        requestId: input.requestId ?? null,
      });

      return {
        showtimeId: result.showtimeId,
        status: "cancelled",
        refundCount: result.refundableOrders.length,
      };
    },

    async getOrderPaymentLog(orderId: string): Promise<{
      orderId: string;
      events: PaymentLogTimelineEntry[];
    }> {
      if (options.repository.orderExists !== undefined) {
        const exists = await options.repository.orderExists(orderId);
        if (!exists) {
          throw new HttpError(404, "Order not found", "ORDER_NOT_FOUND");
        }
      }
      if (options.paymentLogs === undefined) {
        throw new HttpError(503, "Payment log unavailable", "PAYMENT_LOG_UNAVAILABLE");
      }
      const events = await options.paymentLogs.getTimeline(orderId);
      return { orderId, events };
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;

