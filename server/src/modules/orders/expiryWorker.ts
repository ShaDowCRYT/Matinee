import type { Processor } from "bullmq";

import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { HoldStore } from "../holds/store.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import type { OrderExpiryJobData } from "../../jobs/ordersQueue.js";
import { logOrderStateChange } from "./state.js";
import type { ExpirableOrder, OrdersRepository } from "./types.js";

const SWEEP_LIMIT = 100;

export interface OrdersExpiryWorkerDeps {
  repository: OrdersRepository;
  holdStore: HoldStore;
  paymentLogs?: PaymentLogService;
  now?: () => Date;
}

export function createOrdersExpiryWorker(
  deps: OrdersExpiryWorkerDeps,
): Processor<OrderExpiryJobData> {
  const now = deps.now ?? (() => new Date());

  async function releaseOrderHolds(order: {
    id: string;
    userId: string;
    showtimeId: string;
    seatIds: readonly string[];
  }): Promise<void> {
    for (const seatId of order.seatIds) {
      try {
        const result = await deps.holdStore.release(order.showtimeId, seatId, order.userId);
        logger.info("hold outcome", {
          outcome: result === "RELEASED" ? "RELEASED" : "NOT_OWNER",
          userId: order.userId,
          showtimeId: order.showtimeId,
          seatIds: [seatId],
          orderId: order.id,
          requestId: null,
        });
      } catch (error) {
        logger.warn("hold release on expiry failed", {
          orderId: order.id,
          seatId,
          error: getErrorMessage(error),
        });
      }
    }
  }

  async function expireOne(
    order: ExpirableOrder,
    reason: string,
    jobId: string | undefined,
  ): Promise<boolean> {
    const expired = await deps.repository.markOrderExpired(order.id, now());
    if (expired === undefined) {
      return false;
    }
    logOrderStateChange({
      orderId: order.id,
      userId: order.userId,
      from: "pending_payment",
      to: "expired",
      reason,
    });
    await deps.paymentLogs?.writeBestEffort({
      orderId: expired.id,
      txRef: expired.id,
      event: "ORDER_EXPIRED",
      fromStatus: "pending_payment",
      toStatus: "expired",
      amountCents: expired.totalCents,
      currency: expired.currency,
      reasonCode: reason,
      actorType: "system",
      requestId: jobId ?? null,
      dedupeKey: `order-expired:${expired.id}`,
      metadata: {
        ...(jobId === undefined ? {} : { jobId }),
        seatCount: expired.seatIds.length,
      },
    });
    await releaseOrderHolds(order);
    return true;
  }

  return async (job) => {
    if (job.data.kind === "expiry-sweep") {
      const candidates = await deps.repository.listExpiredPendingOrders(now(), SWEEP_LIMIT);
      for (const order of candidates) {
        await expireOne(order, "hold_expired_sweep", job.id);
      }
      return;
    }

    const order = await deps.repository.findOrderById(job.data.orderId);
    if (order === undefined) {
      return;
    }
    if (order.status !== "pending_payment") {
      return;
    }
    if (order.holdExpiresAt.getTime() > now().getTime()) {
      return;
    }
    await expireOne(
      {
        id: order.id,
        userId: order.userId,
        showtimeId: order.showtimeId,
        status: order.status,
        holdExpiresAt: order.holdExpiresAt,
        seatIds: order.seatIds,
      },
      "hold_expired",
      job.id,
    );
  };
}
