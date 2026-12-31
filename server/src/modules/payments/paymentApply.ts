// Copied from rota: server/src/modules/billing/paymentApply.ts (9eb0544). Changes: Matinee orders, seats, cents, hold expiry, late honoured/refunded rules; no teams, plans, subscriptions, or notifications.
import { getErrorMessage } from "../../lib/errors.js";
import type { RefundJobData } from "../../jobs/refundsQueueAdapter.js";
import { logger } from "../../lib/logger.js";
import { logOrderStateChange } from "../orders/state.js";
import type { PaymentApplyOutcome, PaymentsWorkerDeps } from "./types.js";

export interface ApplyVerifiedPaymentInput {
  eventId: string;
  orderId: string;
  txRef: string;
  providerTxId: string;
  attempt?: number;
}

type ApplyVerifiedPaymentDeps = Pick<
  PaymentsWorkerDeps,
  "provider" | "repository" | "holdStore" | "queue" | "paymentLogs"
>;

function errorHttpStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code)) {
      return code;
    }
  }
  return undefined;
}

function mismatchReason(
  verified: {
    txRef: string;
    amountCents: number;
    currency: string;
  },
  order: {
    id: string;
    totalCents: number;
    currency: string;
  },
  inputTxRef: string,
): string {
  if (verified.amountCents !== order.totalCents) return "amount_mismatch";
  if (verified.currency.toUpperCase() !== order.currency.toUpperCase()) return "currency_mismatch";
  if (verified.txRef !== inputTxRef || verified.txRef !== order.id) return "tx_ref_mismatch";
  return "order_mismatch";
}

async function seatsAreFree(
  deps: ApplyVerifiedPaymentDeps,
  showtimeId: string,
  userId: string,
  seatIds: readonly string[],
): Promise<boolean> {
  const bookedSeatIds = await deps.repository.listBookedSeatIds(showtimeId, seatIds);
  if (bookedSeatIds.length > 0) {
    return false;
  }

  const owners = await deps.holdStore.readHoldUserIds(showtimeId, seatIds);
  return seatIds.every((seatId) => {
    const owner = owners.get(seatId);
    return owner === undefined || owner === userId;
  });
}

async function enqueueRefundJob(
  deps: ApplyVerifiedPaymentDeps,
  input: ApplyVerifiedPaymentInput,
  orderId: string,
  providerTxId: string,
  amountCents: number,
  currency: string,
  reason: RefundJobData["reason"],
): Promise<void> {
  try {
    await deps.queue.enqueueRefund({
      kind: "refund-order",
      orderId,
      providerTxId,
      amountCents,
      currency,
      reason,
    });
  } catch (error) {
    logger.warn("refund job enqueue failed; will retry", {
      eventId: input.eventId,
      orderId,
      error: getErrorMessage(error),
    });
    throw error;
  }
}

async function refundVerifiedPayment(
  deps: ApplyVerifiedPaymentDeps,
  input: ApplyVerifiedPaymentInput,
  orderId: string,
  seatIds: string[],
  from: "pending_payment" | "expired" | "failed",
): Promise<PaymentApplyOutcome> {
  const outcome = await deps.repository.markOrderRefundPending({
    orderId,
    providerTxId: input.providerTxId,
    fromStatus: from,
    requestId: input.eventId,
    reasonCode:
      from === "failed"
        ? "late_payment_on_failed_order"
        : from === "expired"
          ? "late_webhook_seat_taken"
          : "booking_conflict_refund",
  });
  const order = outcome.order;
  if (order === undefined || order.status !== "refund_pending") {
    return outcome;
  }
  if (outcome.status === "late_refunded") {
    if (from === "failed") {
      logger.warn("LATE_PAYMENT_ON_FAILED_ORDER", {
        orderId: order.id,
        from: "failed",
        to: "refund_pending",
      });
    }
    logOrderStateChange({
      orderId: order.id,
      userId: order.userId,
      from,
      to: "refund_pending",
      reason:
        from === "expired" || from === "failed"
          ? "late_webhook_seat_taken"
          : "booking_conflict_refund",
      requestId: input.eventId,
    });
  }
  await enqueueRefundJob(
    deps,
    input,
    order.id,
    input.providerTxId,
    order.totalCents,
    order.currency,
    "late_webhook_seat_taken",
  );

  return {
    status: "late_refunded",
    order,
    seatIds: outcome.seatIds.length > 0 ? outcome.seatIds : seatIds,
  };
}

export async function applyVerifiedPayment(
  deps: ApplyVerifiedPaymentDeps,
  input: ApplyVerifiedPaymentInput,
): Promise<PaymentApplyOutcome> {
  const order = await deps.repository.findOrderById(input.orderId);
  if (order === undefined) {
    return { status: "missing", seatIds: [] };
  }
  const seatIds = await deps.repository.listOrderSeatIds(input.orderId);

  if (order.status === "paid") {
    return { status: "duplicate", order, seatIds };
  }
  if (order.status === "refund_pending") {
    if (order.providerTxId === input.providerTxId) {
      await enqueueRefundJob(
        deps,
        input,
        order.id,
        input.providerTxId,
        order.totalCents,
        order.currency,
        "late_webhook_seat_taken",
      );
    }
    return { status: "duplicate", order, seatIds };
  }
  if (order.status === "refunded") {
    return { status: "duplicate", order, seatIds };
  }
  if (
    order.status !== "pending_payment" &&
    order.status !== "expired" &&
    order.status !== "failed"
  ) {
    return { status: "ignored", order, seatIds };
  }

  await deps.paymentLogs?.writeBestEffort({
    orderId: order.id,
    txRef: input.txRef,
    providerTxId: input.providerTxId,
    event: "VERIFICATION_ATTEMPTED",
    actorType: "system",
    requestId: input.eventId,
    metadata: {
      ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
      seatCount: seatIds.length,
    },
  });

  let verified;
  try {
    verified = await deps.provider.verifyTransaction(input.providerTxId);
  } catch (error) {
    const httpStatus = errorHttpStatus(error);
    const providerMessageCode = errorCode(error);
    await deps.paymentLogs?.writeBestEffort({
      orderId: order.id,
      txRef: input.txRef,
      providerTxId: input.providerTxId,
      event: "VERIFICATION_FAILED",
      fromStatus: order.status,
      toStatus: order.status,
      amountCents: order.totalCents,
      currency: order.currency,
      reasonCode: httpStatus === 404 ? "provider_not_found" : "provider_error",
      actorType: "system",
      requestId: input.eventId,
      metadata: {
        ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
        ...(httpStatus === undefined ? {} : { httpStatus }),
        ...(providerMessageCode === undefined ? {} : { providerMessageCode }),
      },
    });
    if (
      order.status === "failed" &&
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      (error as { status?: unknown }).status === 404
    ) {
      return { status: "ignored", order, seatIds };
    }
    logger.warn("payment verification failed; will retry", {
      eventId: input.eventId,
      orderId: input.orderId,
      error: getErrorMessage(error),
    });
    throw error;
  }

  const verifiedSuccess = verified.status.toLowerCase() === "successful";
  const matchesOrder =
    verified.txRef === input.txRef &&
    verified.txRef === order.id &&
    verified.amountCents === order.totalCents &&
    verified.currency.toUpperCase() === order.currency.toUpperCase();

  if (order.status === "failed") {
    if (!verifiedSuccess) {
      return { status: "ignored", order, seatIds };
    }
    if (!matchesOrder) {
      await deps.paymentLogs?.writeBestEffort({
        orderId: order.id,
        txRef: input.txRef,
        providerTxId: input.providerTxId,
        event: "PAYMENT_NEEDS_REVIEW",
        fromStatus: "failed",
        toStatus: "failed",
        amountCents: order.totalCents,
        currency: order.currency,
        reasonCode: mismatchReason(verified, order, input.txRef),
        actorType: "provider",
        requestId: input.eventId,
        dedupeKey: `payment-needs-review:${order.id}`,
        metadata: {
          expectedAmountCents: order.totalCents,
          receivedAmountCents: verified.amountCents,
          expectedCurrency: order.currency,
          receivedCurrency: verified.currency,
          providerStatus: verified.status,
        },
      });
      logger.error("PAYMENT_NEEDS_REVIEW", {
        orderId: order.id,
        expectedAmountCents: order.totalCents,
        paidAmountCents: verified.amountCents,
      });
      return { status: "mismatch", order, seatIds };
    }
    return refundVerifiedPayment(deps, input, order.id, seatIds, "failed");
  }

  const isValid = verifiedSuccess && matchesOrder;
  if (!isValid) {
    let failed = order;
    if (order.status === "pending_payment") {
      failed = (await deps.repository.markOrderFailed(input.orderId)) ?? order;
      if (failed.status === "failed") {
        logOrderStateChange({
          orderId: failed.id,
          userId: failed.userId,
          from: "pending_payment",
          to: "failed",
          reason: "payment_verification_mismatch",
          requestId: input.eventId,
        });
        await deps.paymentLogs?.writeBestEffort({
          orderId: failed.id,
          txRef: input.txRef,
          providerTxId: input.providerTxId,
          event: "VERIFICATION_FAILED",
          fromStatus: "pending_payment",
          toStatus: "failed",
          amountCents: failed.totalCents,
          currency: failed.currency,
          reasonCode: mismatchReason(verified, order, input.txRef),
          actorType: "provider",
          requestId: input.eventId,
          dedupeKey: `verification-failed:${failed.id}:${input.providerTxId}`,
          metadata: {
            expectedAmountCents: order.totalCents,
            receivedAmountCents: verified.amountCents,
            expectedCurrency: order.currency,
            receivedCurrency: verified.currency,
            providerStatus: verified.status,
            ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
          },
        });
      }
    }
    return { status: "mismatch", order: failed, seatIds };
  }

  if (
    order.status === "expired" &&
    !(await seatsAreFree(deps, order.showtimeId, order.userId, seatIds))
  ) {
    return refundVerifiedPayment(deps, input, order.id, seatIds, "expired");
  }

  const outcome = await deps.repository.applyPaidOrder({
    orderId: input.orderId,
    providerTxId: input.providerTxId,
    allowedStatus: order.status,
    requestId: input.eventId,
  });
  if (outcome.status === "applied" && outcome.order !== undefined) {
    logOrderStateChange({
      orderId: outcome.order.id,
      userId: outcome.order.userId,
      from: order.status,
      to: "paid",
      reason: order.status === "expired" ? "late_webhook_honoured" : "webhook_verified",
      requestId: input.eventId,
    });
    if (order.status === "expired") {
      return { ...outcome, status: "late_honoured" };
    }
    return outcome;
  }
  if (outcome.status === "conflict") {
    return refundVerifiedPayment(deps, input, order.id, seatIds, order.status);
  }
  return outcome;
}
