import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { webhookHeadersSchema, webhookPayloadSchema } from "./schema.js";
import type { PaymentsServiceDeps, WebhookReceipt } from "./types.js";

export function createPaymentsService(deps: PaymentsServiceDeps) {
  return {
    async receiveWebhook(rawBody: string, headers: unknown): Promise<WebhookReceipt> {
      const parsedHeaders = webhookHeadersSchema.safeParse(headers);
      if (
        !parsedHeaders.success ||
        !deps.provider.verifyWebhookAuth(
          headers as Record<string, string | string[] | undefined>,
        )
      ) {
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
