import { randomUUID } from "node:crypto";

import type { Database } from "../../db/client.js";
import { HttpError, getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { addDaysToDate } from "../catalogue/dates.js";
import type { TicketSigner } from "../../lib/tickets.js";
import type { HoldStore } from "../holds/store.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import type { PaymentProvider } from "../../providers/payments/types.js";
import { beginIdempotentRequest, type IdempotencyRepository } from "./idempotency.js";
import { calculateOrderPricing, type PricingSettings } from "./pricing.js";
import { logOrderStateChange } from "./state.js";
import type {
  CheckoutResponse,
  OrderRecord,
  OrderResponse,
  OrdersRepository,
} from "./types.js";
import type { OrdersQueue } from "../../jobs/ordersQueueAdapter.js";

export interface OrdersServiceOptions extends PricingSettings {
  db: Database;
  repository: OrdersRepository;
  idempotencyRepository: IdempotencyRepository;
  holdStore: HoldStore;
  ticketSigner?: TicketSigner;
  provider?: PaymentProvider;
  queue?: OrdersQueue;
  publicApiUrl?: string;
  holdTtlSeconds: number;
  currency: string;
  paymentLogs?: PaymentLogService;
  now?: () => Date;
}

export interface CheckoutInput {
  userId: string;
  email: string;
  showtimeId: string;
  seatIds: readonly string[];
  idempotencyKey: string;
  requestId?: string;
}

async function toOrderResponse(
  order: OrderRecord,
  ticketSigner?: TicketSigner,
): Promise<OrderResponse> {
  if (order.showtime === undefined) {
    throw new Error("Order showtime summary is required");
  }
  const ticketToken =
    order.status === "paid" && ticketSigner !== undefined
      ? await ticketSigner.sign({
          orderId: order.id,
          showtimeId: order.showtime.id,
          seatCount: order.seats.length,
          expiresAt: addDaysToDate(order.showtime.startsAt, 1),
        })
      : undefined;
  return {
    orderId: order.id,
    showtimeId: order.showtimeId,
    status: order.status,
    subtotalCents: order.subtotalCents,
    serviceFeeCents: order.serviceFeeCents,
    totalCents: order.totalCents,
    currency: order.currency,
    providerTxId: order.providerTxId,
    holdExpiresAt: order.holdExpiresAt.toISOString(),
    seats: order.seats,
    showtime: {
      id: order.showtime.id,
      screenId: order.showtime.screenId,
      startsAt: order.showtime.startsAt.toISOString(),
      status: order.showtime.status,
    },
    ...(ticketToken === undefined ? {} : { ticketToken }),
  };
}

function asProviderError(error: unknown): HttpError {
  if (error instanceof HttpError) {
    return error;
  }
  logger.warn("payment provider failed", { error: getErrorMessage(error) });
  return new HttpError(502, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
}

export function createOrdersService(options: OrdersServiceOptions) {
  const {
    db,
    repository,
    idempotencyRepository,
    holdStore,
    holdTtlSeconds,
    serviceFeePercent,
    serviceFeeMinCents,
    currency,
  } = options;
  const now = options.now ?? (() => new Date());
  const queue = options.queue;

  function assertPaymentsReady(): { provider: PaymentProvider; publicApiUrl: string } {
    if (options.provider === undefined || options.publicApiUrl === undefined) {
      throw new HttpError(503, "Payments not available", "PAYMENT_PROVIDER_UNAVAILABLE");
    }
    return { provider: options.provider, publicApiUrl: options.publicApiUrl };
  }

  function logHoldOutcome(input: {
    outcome: "OWNED" | "NOT_OWNED" | "REFRESHED" | "RELEASED" | "UNAVAILABLE";
    userId: string;
    showtimeId: string;
    seatIds: readonly string[];
    requestId?: string;
    orderId?: string;
  }): void {
    logger.info("hold outcome", {
      outcome: input.outcome,
      userId: input.userId,
      showtimeId: input.showtimeId,
      seatIds: input.seatIds,
      orderId: input.orderId ?? null,
      requestId: input.requestId ?? null,
    });
  }

  async function releaseHolds(input: {
    showtimeId: string;
    seatIds: readonly string[];
    userId: string;
    requestId?: string;
    orderId?: string;
  }): Promise<void> {
    for (const seatId of input.seatIds) {
      const result = await holdStore.release(input.showtimeId, seatId, input.userId);
      logHoldOutcome({
        outcome: result === "RELEASED" ? "RELEASED" : "NOT_OWNED",
        userId: input.userId,
        showtimeId: input.showtimeId,
        seatIds: [seatId],
        requestId: input.requestId,
        orderId: input.orderId,
      });
    }
  }

  async function failOrder(input: {
    orderId: string;
    userId: string;
    reason: string;
    requestId?: string;
  }): Promise<OrderRecord | undefined> {
    const failed = await repository.markOrderFailed(input.orderId);
    if (failed === undefined) {
      return undefined;
    }
    logOrderStateChange({
      orderId: failed.id,
      userId: input.userId,
      from: "pending_payment",
      to: "failed",
      reason: input.reason,
      requestId: input.requestId,
    });
    return failed;
  }

  async function checkout(input: CheckoutInput): Promise<CheckoutResponse> {
    const { provider, publicApiUrl } = assertPaymentsReady();
    const seatIds = [...input.seatIds].sort();
    const begun = await beginIdempotentRequest(idempotencyRepository, db, input.userId, input.idempotencyKey, {
      method: "POST",
      path: "/orders/checkout",
      userId: input.userId,
      showtimeId: input.showtimeId,
      seatIds,
    });
    if (begun.replay !== undefined) {
      return begun.replay.body as CheckoutResponse;
    }

    let createdOrder: OrderRecord | undefined;
    let providerAttempted = false;
    let providerSucceeded = false;
    let cleanupDone = false;
    try {
      const showtime = await repository.findShowtime(input.showtimeId);
      if (showtime === undefined) {
        throw new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND");
      }
      if (showtime.status !== "scheduled") {
        throw new HttpError(409, "Showtime is cancelled", "SHOWTIME_CANCELLED");
      }
      if (showtime.startsAt.getTime() <= now().getTime()) {
        throw new HttpError(409, "Showtime has started", "SHOWTIME_CLOSED");
      }
      if (showtime.currency !== currency) {
        throw new HttpError(409, "Unsupported currency", "UNSUPPORTED_CURRENCY");
      }
      if (await repository.hasOpenOrder(input.userId, input.showtimeId)) {
        throw new HttpError(409, "Order already in progress", "ORDER_IN_PROGRESS");
      }

      const seats = await repository.findSeats(seatIds);
      if (seats.length !== seatIds.length || seats.some((seat) => seat.screenId !== showtime.screenId)) {
        throw new HttpError(404, "Seat not found", "SEAT_NOT_FOUND");
      }

      const sold = new Set(await repository.listSoldSeatIds(input.showtimeId));
      if (seatIds.some((seatId) => sold.has(seatId))) {
        throw new HttpError(409, "Seat is already sold", "SEAT_SOLD");
      }

      let holdOwners: Map<string, string>;
      try {
        holdOwners = await holdStore.readHoldUserIds(input.showtimeId, seatIds);
      } catch (error) {
        logger.warn("hold ownership check failed", {
          requestId: input.requestId ?? null,
          userId: input.userId,
          showtimeId: input.showtimeId,
          error: getErrorMessage(error),
        });
        logHoldOutcome({
          outcome: "UNAVAILABLE",
          userId: input.userId,
          showtimeId: input.showtimeId,
          seatIds,
          requestId: input.requestId,
        });
        throw new HttpError(503, "Holds are temporarily unavailable", "HOLDS_UNAVAILABLE");
      }
      const missingSeatIds = seatIds.filter((seatId) => holdOwners.get(seatId) !== input.userId);
      if (missingSeatIds.length > 0) {
        logHoldOutcome({
          outcome: "NOT_OWNED",
          userId: input.userId,
          showtimeId: input.showtimeId,
          seatIds,
          requestId: input.requestId,
        });
        throw new HttpError(409, "One or more seats are no longer held", "HOLD_EXPIRED", {
          details: { seatIds: missingSeatIds },
        });
      }
      logHoldOutcome({
        outcome: "OWNED",
        userId: input.userId,
        showtimeId: input.showtimeId,
        seatIds,
        requestId: input.requestId,
      });

      const pricing = calculateOrderPricing(
        seatIds.map(() => showtime.priceCents),
        { serviceFeePercent, serviceFeeMinCents },
      );
      const holdExpiresAt = new Date(now().getTime() + holdTtlSeconds * 1000);
      const order = await repository.createOrder({
        id: randomUUID(),
        userId: input.userId,
        showtimeId: input.showtimeId,
        seatIds,
        subtotalCents: pricing.subtotalCents,
        serviceFeeCents: pricing.serviceFeeCents,
        totalCents: pricing.totalCents,
        currency,
        holdExpiresAt,
        requestId: input.requestId,
      });
      createdOrder = order;
      logOrderStateChange({
        orderId: order.id,
        userId: input.userId,
        from: "none",
        to: "pending_payment",
        reason: "checkout_created",
        requestId: input.requestId,
      });

      let refreshed: Awaited<ReturnType<HoldStore["refresh"]>>;
      try {
        refreshed = await holdStore.refresh(input.showtimeId, seatIds, input.userId);
      } catch (error) {
        logger.warn("hold refresh failed", {
          requestId: input.requestId ?? null,
          userId: input.userId,
          orderId: order.id,
          showtimeId: input.showtimeId,
          error: getErrorMessage(error),
        });
        refreshed = "NOT_OWNER";
      }
      logHoldOutcome({
        outcome: refreshed === "REFRESHED" ? "REFRESHED" : "NOT_OWNED",
        userId: input.userId,
        showtimeId: input.showtimeId,
        seatIds,
        requestId: input.requestId,
        orderId: order.id,
      });
      if (refreshed === "NOT_OWNER") {
        const currentOwners = await holdStore.readHoldUserIds(input.showtimeId, seatIds).catch(() => new Map<string, string>());
        const missingSeatIds = seatIds.filter((seatId) => currentOwners.get(seatId) !== input.userId);
        await failOrder({
          orderId: order.id,
          userId: input.userId,
          reason: "hold_refresh_failed",
          requestId: input.requestId,
        });
        await releaseHolds({
          showtimeId: input.showtimeId,
          seatIds,
          userId: input.userId,
          requestId: input.requestId,
          orderId: order.id,
        }).catch(() => undefined);
        await idempotencyRepository
          .deleteInProgress(db, input.userId, input.idempotencyKey, begun.requestHash)
          .catch(() => undefined);
        cleanupDone = true;
        throw new HttpError(409, "One or more seats are no longer held", "HOLD_EXPIRED", {
          details: { seatIds: missingSeatIds.length > 0 ? missingSeatIds : seatIds },
        });
      }

      providerAttempted = true;
      const checkout = await provider.createCheckout({
        txRef: order.id,
        amountCents: order.totalCents,
        currency: order.currency,
        redirectUrl: `${publicApiUrl.replace(/\/$/, "")}/payments/return`,
        customerEmail: input.email,
        title: "Matinee tickets",
        meta: { orderId: order.id, showtimeId: input.showtimeId },
      });

      providerSucceeded = true;
      const response: CheckoutResponse = {
        orderId: order.id,
        status: "pending_payment",
        checkoutUrl: checkout.checkoutUrl,
        subtotalCents: order.subtotalCents,
        serviceFeeCents: order.serviceFeeCents,
        totalCents: order.totalCents,
        currency: order.currency,
        holdExpiresAt: order.holdExpiresAt.toISOString(),
      };
      await idempotencyRepository.markCompleted(
        db,
        input.userId,
        input.idempotencyKey,
        begun.requestHash,
        200,
        response,
      );
      if (queue !== undefined) {
        const delayMs = Math.max(0, order.holdExpiresAt.getTime() - now().getTime());
        try {
          await queue.enqueueExpireOrder({ orderId: order.id }, { delayMs });
        } catch (error) {
          logger.warn("expire order job enqueue failed", {
            orderId: order.id,
            requestId: input.requestId ?? null,
            error: getErrorMessage(error),
          });
        }
      }
      return response;
    } catch (error) {
      if (!cleanupDone && !providerSucceeded) {
        if (createdOrder !== undefined) {
          const failed = await failOrder({
            orderId: createdOrder.id,
            userId: input.userId,
            reason: providerAttempted ? "provider_failed" : "checkout_failed",
            requestId: input.requestId,
          }).catch(() => undefined);
          if (providerAttempted && failed !== undefined) {
            await options.paymentLogs?.writeBestEffort({
              orderId: failed.id,
              txRef: failed.id,
              event: "CHECKOUT_PROVIDER_ERROR",
              fromStatus: "pending_payment",
              toStatus: "failed",
              amountCents: failed.totalCents,
              currency: failed.currency,
              reasonCode: "provider_failed",
              actorType: "provider",
              requestId: input.requestId ?? null,
              dedupeKey: `checkout-provider-error:${failed.id}`,
              metadata: { httpStatus: error instanceof HttpError ? error.status : 502 },
            });
          }
          await releaseHolds({
            showtimeId: createdOrder.showtimeId,
            seatIds: createdOrder.seatIds,
            userId: input.userId,
            requestId: input.requestId,
            orderId: createdOrder.id,
          }).catch(() => undefined);
        }
        await idempotencyRepository
          .deleteInProgress(db, input.userId, input.idempotencyKey, begun.requestHash)
          .catch(() => undefined);
      }
      if (error instanceof HttpError) {
        throw error;
      }
      throw asProviderError(error);
    }
  }

  return {
    checkout,

    async getOrder(input: { userId: string; orderId: string }): Promise<OrderResponse> {
      const order = await repository.findOrderForUser(input.orderId, input.userId);
      if (order === undefined) {
        throw new HttpError(404, "Order not found", "ORDER_NOT_FOUND");
      }
      return toOrderResponse(order, options.ticketSigner);
    },

    async cancelOrder(input: {
      userId: string;
      orderId: string;
      requestId?: string;
    }): Promise<OrderResponse> {
      const order = await repository.findOrderForUser(input.orderId, input.userId);
      if (order === undefined) {
        throw new HttpError(404, "Order not found", "ORDER_NOT_FOUND");
      }
      if (order.status === "failed") {
        return toOrderResponse(order, options.ticketSigner);
      }
      if (order.status !== "pending_payment") {
        throw new HttpError(409, "Order cannot be cancelled", "ORDER_NOT_CANCELLABLE");
      }

      await releaseHolds({
        showtimeId: order.showtimeId,
        seatIds: order.seatIds,
        userId: input.userId,
        requestId: input.requestId,
        orderId: order.id,
      });
      const failed = await failOrder({
        orderId: order.id,
        userId: input.userId,
        reason: "customer_cancelled",
        requestId: input.requestId,
      });
      if (failed !== undefined) {
        await options.paymentLogs?.writeBestEffort({
          orderId: failed.id,
          txRef: failed.id,
          event: "ORDER_CANCELLED_BY_USER",
          fromStatus: "pending_payment",
          toStatus: "failed",
          amountCents: failed.totalCents,
          currency: failed.currency,
          reasonCode: "customer_cancelled",
          actorType: "user",
          actorId: input.userId,
          requestId: input.requestId ?? null,
          dedupeKey: `order-cancelled-by-user:${failed.id}`,
          metadata: { seatCount: failed.seatIds.length },
        });
      }
      const updated = await repository.findOrderForUser(order.id, input.userId);
      return toOrderResponse(updated ?? order, options.ticketSigner);
    },
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;
