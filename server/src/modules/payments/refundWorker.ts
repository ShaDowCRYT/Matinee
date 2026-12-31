import type { Processor } from "bullmq";

import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { logOrderStateChange } from "../orders/state.js";
import { REFUND_MAX_ATTEMPTS, type RefundJobData } from "../../jobs/refundsQueue.js";
import type { PaymentsWorkerDeps } from "./types.js";

type RefundWorkerDeps = Pick<PaymentsWorkerDeps, "provider" | "repository" | "paymentLogs">;

function shortCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^[A-Za-z0-9_-]{1,40}$/.test(trimmed) ? trimmed : undefined;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    return shortCode((error as { code?: unknown }).code);
  }
  return undefined;
}

function errorHttpStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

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

    const attempt = job.attemptsMade + 1;
    const jobId = typeof job.id === "string" && job.id.length > 0 ? job.id : `refund-${orderId}`;
    await deps.paymentLogs?.writeBestEffort({
      orderId,
      txRef: orderId,
      providerTxId,
      event: "REFUND_REQUESTED",
      fromStatus: "refund_pending",
      toStatus: "refund_pending",
      amountCents,
      currency,
      reasonCode: reason,
      actorType: "system",
      requestId: jobId,
      dedupeKey: `refund-requested:${orderId}:${attempt}`,
      metadata: { attempt, refundId: jobId, jobId },
    });

    async function logRejected(input: {
      providerStatus?: string;
      providerMessageCode?: string;
      httpStatus?: number;
    }): Promise<void> {
      await deps.paymentLogs?.writeBestEffort({
        orderId,
        txRef: orderId,
        providerTxId,
        event: "REFUND_REJECTED",
        fromStatus: "refund_pending",
        toStatus: "refund_pending",
        amountCents,
        currency,
        reasonCode: reason,
        actorType: "system",
        requestId: jobId,
        dedupeKey: `refund-rejected:${orderId}:${attempt}`,
        metadata: {
          attempt,
          refundId: jobId,
          jobId,
          ...(input.providerStatus === undefined ? {} : { providerStatus: input.providerStatus }),
          ...(input.providerMessageCode === undefined
            ? {}
            : { providerMessageCode: input.providerMessageCode }),
          ...(input.httpStatus === undefined ? {} : { httpStatus: input.httpStatus }),
        },
      });
      if (attempt >= REFUND_MAX_ATTEMPTS) {
        await deps.paymentLogs?.writeBestEffort({
          orderId,
          txRef: orderId,
          providerTxId,
          event: "REFUND_STUCK",
          fromStatus: "refund_pending",
          toStatus: "refund_pending",
          amountCents,
          currency,
          reasonCode: "refund_stuck",
          actorType: "system",
          requestId: jobId,
          dedupeKey: `refund-stuck:${orderId}`,
          metadata: { attempt, refundId: jobId, jobId },
        });
      }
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
      await logRejected({
        providerStatus: "error",
        providerMessageCode: errorCode(error) ?? "PROVIDER_ERROR",
        httpStatus: errorHttpStatus(error),
      });
      const fields = { orderId, message: getErrorMessage(error) };
      if (job.attemptsMade + 1 >= REFUND_MAX_ATTEMPTS) {
        logger.error("REFUND_STUCK", fields);
      }
      throw error;
    }
    if (result.status !== "success") {
      await logRejected({
        providerStatus: shortCode(result.status) ?? "unknown",
        providerMessageCode: "REFUND_REJECTED",
      });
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
      requestId: jobId,
      reasonCode: reason,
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
