import { logger } from "../../lib/logger.js";
import type { OrderStatus } from "./types.js";

export function logOrderStateChange(input: {
  orderId: string;
  userId: string;
  from: OrderStatus | "none";
  to: OrderStatus;
  reason: string;
  requestId?: string;
}): void {
  logger.info("payment state change", {
    orderId: input.orderId,
    userId: input.userId,
    from: input.from,
    to: input.to,
    reason: input.reason,
    requestId: input.requestId ?? null,
  });
}
