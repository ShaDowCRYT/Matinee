import type {
  AvailabilityResult,
  CheckoutResponse,
  OrderResponse,
  SeatMapResult,
} from "../../api/types";
import { serverOffsetMs } from "../../lib/serverClock";
import type { IdempotencyStore } from "./idempotency";
import { checkoutSignature } from "./logic";

export type CheckoutStartDeps = {
  fetchSeatMap: (showtimeId: string, signal?: AbortSignal) => Promise<SeatMapResult>;
  fetchAvailability: (showtimeId: string, signal?: AbortSignal) => Promise<AvailabilityResult>;
  getOrder: (orderId: string, signal?: AbortSignal) => Promise<OrderResponse>;
  checkoutOrder: (
    input: { showtimeId: string; seatIds: readonly string[]; idempotencyKey: string },
    signal?: AbortSignal,
  ) => Promise<CheckoutResponse>;
};

export type CheckoutStartInput = {
  showtimeId: string;
  existingOrderId?: string;
  paramSeatIds: readonly string[];
  idempotency: IdempotencyStore;
  deps: CheckoutStartDeps;
  now?: () => number;
  onSeatMap?: (seatMap: SeatMapResult | null) => void;
  onServerOffset?: (offsetMs: number) => void;
  onAttempt?: (attempt: { seatIds: string[]; idempotencyKey: string }) => void;
};

export type CheckoutStartResult =
  | { mode: "existing"; order: OrderResponse; seatMap: SeatMapResult | null }
  | {
      mode: "created";
      order: OrderResponse;
      checkout: CheckoutResponse;
      seatMap: SeatMapResult;
      serverOffsetMs: number;
    }
  | {
      mode: "hold_expired";
      seatMap: SeatMapResult;
      seatIds: string[];
      serverOffsetMs: number;
    };

export async function startCheckout(input: CheckoutStartInput): Promise<CheckoutStartResult> {
  const { deps, showtimeId } = input;

  if (input.existingOrderId) {
    const order = await deps.getOrder(input.existingOrderId);
    input.onServerOffset?.(0);
    const seatMap = await deps.fetchSeatMap(order.showtimeId).catch(() => null);
    input.onSeatMap?.(seatMap);
    return { mode: "existing", order, seatMap };
  }

  const seatMap = await deps.fetchSeatMap(showtimeId);
  input.onSeatMap?.(seatMap);
  const availability = await deps.fetchAvailability(showtimeId);
  const offset = serverOffsetMs(
    availability.serverTime,
    (input.now ?? (() => Date.now()))(),
  );
  input.onServerOffset?.(offset);
  const heldIds = availability.myHolds.map((hold) => hold.seatId);
  if (heldIds.length === 0) {
    return {
      mode: "hold_expired",
      seatMap,
      seatIds: [...input.paramSeatIds],
      serverOffsetMs: offset,
    };
  }

  const idempotencyKey = input.idempotency.keyFor(checkoutSignature(showtimeId, heldIds));
  input.onAttempt?.({ seatIds: heldIds, idempotencyKey });
  const checkout = await deps.checkoutOrder({
    showtimeId,
    seatIds: heldIds,
    idempotencyKey,
  });
  const order = await deps.getOrder(checkout.orderId);
  return {
    mode: "created",
    order,
    checkout,
    seatMap,
    serverOffsetMs: offset,
  };
}
