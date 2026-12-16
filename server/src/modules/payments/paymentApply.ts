// Copied from rota: server/src/modules/billing/paymentApply.ts (9eb0544). Changes: Matinee orders, seats, and cents; no teams, plans, subscriptions, or notifications.
import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { logOrderStateChange } from "../orders/state.js";
import type { PaymentApplyOutcome, PaymentsWorkerDeps } from "./types.js";

export interface ApplyVerifiedPaymentInput {
  eventId: string;
  orderId: string;
  txRef: string;
  providerTxId: string;
}

export async function applyVerifiedPayment(
  deps: Pick<PaymentsWorkerDeps, "provider" | "repository">,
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
  if (order.status !== "pending_payment") {
    return { status: "ignored", order, seatIds };
  }

  let verified;
  try {
    verified = await deps.provider.verifyTransaction(input.providerTxId);
  } catch (error) {
    logger.warn("payment verification failed; will retry", {
      eventId: input.eventId,
      orderId: input.orderId,
      error: getErrorMessage(error),
    });
    throw error;
  }

  const isValid =
    verified.status.toLowerCase() === "successful" &&
    verified.txRef === input.txRef &&
    verified.amountCents === order.totalCents &&
    verified.currency.toUpperCase() === order.currency.toUpperCase();
  if (!isValid) {
    const failed = await deps.repository.markOrderFailed(input.orderId);
    if (failed !== undefined) {
      logOrderStateChange({
        orderId: failed.id,
        userId: failed.userId,
        from: "pending_payment",
        to: "failed",
        reason: "payment_verification_mismatch",
        requestId: input.eventId,
      });
    }
    return { status: "mismatch", order: failed ?? order, seatIds };
  }

  const outcome = await deps.repository.applyPaidOrder({
    orderId: input.orderId,
    providerTxId: input.providerTxId,
  });
  if (outcome.status === "applied" && outcome.order !== undefined) {
    logOrderStateChange({
      orderId: outcome.order.id,
      userId: outcome.order.userId,
      from: "pending_payment",
      to: "paid",
      reason: "webhook_verified",
      requestId: input.eventId,
    });
  } else if (outcome.status === "conflict") {
    logger.warn("payment booking conflict", {
      eventId: input.eventId,
      orderId: input.orderId,
      reason: "LATE_OR_CONFLICT",
    });
  }
  return outcome;
}
