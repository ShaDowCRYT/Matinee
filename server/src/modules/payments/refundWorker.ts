import type { Processor } from "bullmq";

import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { logOrderStateChange } from "../orders/state.js";
import { REFUND_MAX_ATTEMPTS, type RefundJobData } from "../../jobs/refundsQueue.js";
import type { PaymentsWorkerDeps } from "./types.js";

type RefundWorkerDeps = Pick<PaymentsWorkerDeps, "provider" | "repository">;

export function createPaymentsRefundWorker(
  deps: RefundWorkerDeps,
): Processor<RefundJobData> {
  return async (job) => {
    const { orderId, providerTxId, amountCents, currency, reason } = job.data;
    const order = await deps.repository.findOrderById(orderId);
    if (order === undefined || order.status !== "refund_pending") {
      return;
    }
    if (
      order.providerTxId !== providerTxId ||
      order.totalCents !== amountCents ||
      order.currency.toUpperCase() !== currency.toUpperCase()
    ) {
      logger.error("refund job data does not match order", { orderId });
      throw new Error("refund job data does not match order");
    }

    let result;
    try {
      result = await deps.provider.refundTransaction({
        providerTxId,
        amountCents,
        currency,
        reason,
      });
    } catch (error) {
      const fields = { orderId, message: getErrorMessage(error) };
      if (job.attemptsMade + 1 >= REFUND_MAX_ATTEMPTS) {
        logger.error("REFUND_STUCK", fields);
      }
      throw error;
    }
    if (result.status !== "success") {
      const fields = {
        orderId,
        status: result.status,
        ...(result.message !== undefined ? { message: result.message } : {}),
      };
      logger.warn("refund rejected by provider", fields);
      if (job.attemptsMade + 1 >= REFUND_MAX_ATTEMPTS) {
        logger.error("REFUND_STUCK", fields);
      }
      throw new Error("refund rejected by provider");
    }

    const outcome = await deps.repository.markOrderRefunded({
      orderId,
      providerRef: result.providerRef,
      providerTxId,
    });
    if (outcome.status === "refunded" && outcome.order !== undefined) {
      logOrderStateChange({
        orderId: outcome.order.id,
        userId: outcome.order.userId,
        from: "refund_pending",
        to: "refunded",
        reason: "refund_accepted",
        requestId: job.id,
      });
    }
  };
}
