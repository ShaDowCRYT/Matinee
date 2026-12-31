import type { Processor } from "bullmq";

import { deleteCacheKey } from "../../lib/cache.js";
import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { PaymentWebhookJobData } from "../../jobs/paymentsQueue.js";
import { soldSeatsCacheKey } from "../holds/availability.js";
import { applyVerifiedPayment } from "./paymentApply.js";
import type { PaymentsWorkerDeps } from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuidLike(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function payloadProviderTxId(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) {
    return "";
  }
  const record = payload as { data?: { id?: unknown }; id?: unknown };
  const id = record.data?.id ?? record.id;
  if (typeof id === "string" || typeof id === "number") {
    return String(id);
  }
  return "";
}

export function createPaymentsWebhookWorker(
  deps: PaymentsWorkerDeps,
): Processor<PaymentWebhookJobData> {
  return async (job) => {
    const { eventKey, orderId, txRef } = job.data;
    const event = await deps.repository.findEvent(eventKey);
    if (event === undefined || event.processedAt !== null) {
      if (event !== undefined && event.processedAt !== null) {
        await deps.paymentLogs?.writeBestEffort({
          orderId: isUuidLike(orderId) ? orderId : null,
          txRef,
          event: "WEBHOOK_DUPLICATE",
          actorType: "provider",
          requestId: eventKey,
          metadata: { jobId: String(job.id ?? eventKey) },
        });
      }
      return;
    }

    const providerTxId = payloadProviderTxId(event.payload);
    if (providerTxId.length === 0) {
      await deps.repository.markEventProcessed(eventKey);
      return;
    }

    let result;
    try {
      result = await applyVerifiedPayment(
        {
          provider: deps.provider,
          repository: deps.repository,
          holdStore: deps.holdStore,
          queue: deps.queue,
          paymentLogs: deps.paymentLogs,
        },
        {
          eventId: eventKey,
          orderId,
          txRef,
          providerTxId,
          attempt: job.attemptsMade + 1,
        },
      );
    } catch (error) {
      logger.warn("payment webhook worker will retry", {
        eventId: eventKey,
        orderId,
        error: getErrorMessage(error),
      });
      throw error;
    }

    if (result.order !== undefined) {
      for (const seatId of result.seatIds) {
        try {
          const release = await deps.holdStore.release(
            result.order.showtimeId,
            seatId,
            result.order.userId,
          );
          logger.info("hold outcome", {
            outcome: release === "RELEASED" ? "RELEASED" : "NOT_OWNER",
            userId: result.order.userId,
            showtimeId: result.order.showtimeId,
            seatIds: [seatId],
            orderId: result.order.id,
            requestId: eventKey,
          });
        } catch (error) {
          logger.warn("hold release after payment failed", {
            eventId: eventKey,
            orderId: result.order.id,
            seatId,
            error: getErrorMessage(error),
          });
        }
      }
      await deleteCacheKey(deps.cacheStore, soldSeatsCacheKey(result.order.showtimeId));
    }

    await deps.repository.markEventProcessed(eventKey);

    if (result.status === "mismatch") {
      logger.warn("payment webhook verification mismatch", {
        eventId: eventKey,
        orderId,
      });
    }
    if (result.status === "late_honoured") {
      logger.info("late webhook honoured", { eventId: eventKey, orderId });
    }
    if (result.status === "late_refunded") {
      logger.info("late webhook refunded", { eventId: eventKey, orderId });
    }
  };
}
