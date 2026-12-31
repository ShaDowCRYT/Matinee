import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { hashRateLimitValue } from "../../middleware/rateLimit.js";
import { webhookHeadersSchema, webhookPayloadSchema } from "./schema.js";
import type { PaymentsServiceDeps, WebhookReceipt } from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeOrderId(value: string): string | null {
  return UUID_PATTERN.test(value) ? value : null;
}

export interface WebhookRequestContext {
  ip?: string;
  requestId?: string;
}

export function createPaymentsService(deps: PaymentsServiceDeps) {
  async function logSignatureRejected(context?: WebhookRequestContext): Promise<void> {
    if (deps.paymentLogs === undefined) return;
    const ipHash = hashRateLimitValue(context?.ip ?? "unknown");
    if (deps.signatureRejectLimiter !== undefined) {
      try {
        await deps.signatureRejectLimiter.consume(
          `payment-log:webhook-signature-rejected:${ipHash}`,
          1,
          60,
        );
      } catch {
        return;
      }
    }
    await deps.paymentLogs.writeBestEffort({
      event: "WEBHOOK_SIGNATURE_REJECTED",
      reasonCode: "invalid_signature",
      actorType: "system",
      requestId: context?.requestId ?? null,
      metadata: { httpStatus: 401 },
    });
  }

  return {
    async receiveWebhook(
      rawBody: string,
      headers: unknown,
      context?: WebhookRequestContext,
    ): Promise<WebhookReceipt> {
      const parsedHeaders = webhookHeadersSchema.safeParse(headers);
      if (
        !parsedHeaders.success ||
        !deps.provider.verifyWebhookAuth(
          headers as Record<string, string | string[] | undefined>,
        )
      ) {
        await logSignatureRejected(context);
        throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
      }

      let payload: unknown;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
      }
      const parsedPayload = webhookPayloadSchema.safeParse(payload);
      if (!parsedPayload.success) {
        throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
      }

      const parsed = deps.provider.parseWebhook(parsedPayload.data);
      if (parsed === undefined) {
        const summary = deps.provider.describeIgnoredWebhook(parsedPayload.data);
        logger.info("payment webhook ignored", {
          topLevelKeys: summary.topLevelKeys,
          dataKeys: summary.dataKeys,
          ...(summary.eventName !== undefined ? { eventName: summary.eventName } : {}),
        });
        return { status: "ignored" };
      }

      const eventId = `${parsed.eventName}:${parsed.providerTxId}:${parsed.dedupeStatus}`;
      const safePayload = {
        event: parsed.eventName,
        data: {
          id: parsed.providerTxId,
          tx_ref: parsed.txRef,
        },
      };

      await deps.paymentLogs?.writeBestEffort({
        orderId: safeOrderId(parsed.txRef),
        txRef: parsed.txRef,
        providerTxId: parsed.providerTxId,
        event: "WEBHOOK_RECEIVED",
        actorType: "provider",
        requestId: context?.requestId ?? null,
        dedupeKey: `webhook-received:${eventId}`,
      });

      let insertResult: "inserted" | "duplicate";
      try {
        insertResult = await deps.repository.insertEvent({
          eventId,
          payload: safePayload,
        });
      } catch {
        throw new HttpError(503, "Event store unavailable", "WEBHOOK_STORE_UNAVAILABLE");
      }

      if (insertResult === "duplicate") {
        await deps.paymentLogs?.writeBestEffort({
          orderId: safeOrderId(parsed.txRef),
          txRef: parsed.txRef,
          providerTxId: parsed.providerTxId,
          event: "WEBHOOK_DUPLICATE",
          actorType: "provider",
          requestId: context?.requestId ?? null,
          metadata: { httpStatus: 200 },
        });
        let existing;
        try {
          existing = await deps.repository.findEvent(eventId);
        } catch {
          throw new HttpError(503, "Event store unavailable", "WEBHOOK_STORE_UNAVAILABLE");
        }
        if (existing?.processedAt != null) {
          return { status: "duplicate" };
        }
      }

      try {
        await deps.queue.enqueueWebhook({
          eventKey: eventId,
          orderId: parsed.txRef,
          txRef: parsed.txRef,
        });
      } catch {
        throw new HttpError(503, "Job queue unavailable", "PAYMENT_QUEUE_UNAVAILABLE");
      }

      return { status: insertResult === "duplicate" ? "duplicate" : "queued" };
    },
  };
}

export type PaymentsService = ReturnType<typeof createPaymentsService>;
