import { describe, expect, it, vi } from "vitest";

import type {
  AvailabilityResult,
  CheckoutResponse,
  OrderResponse,
  SeatMapResult,
} from "../../api/types";
import { startCheckout } from "./checkoutStart";
import { createIdempotencyStore } from "./idempotency";

const SEAT_MAP: SeatMapResult = {
  showtime: {
    id: "show-1",
    startsAt: "2026-12-27T16:30:00.000Z",
    priceCents: 900,
    currency: "USD",
    status: "scheduled",
    movie: { tmdbId: 101, title: "The Long Night Ahead", posterUrl: null },
    cinema: { id: "cinema-1", name: "Marigold", area: "Lekki" },
    screen: { id: "screen-1", name: "Screen 1" },
  },
  layout: {
    rows: 1,
    cols: 2,
    seats: [
      { id: "s1", rowLabel: "F", seatNumber: 7, gridRow: 1, gridCol: 1, type: "standard" },
      { id: "s2", rowLabel: "F", seatNumber: 8, gridRow: 1, gridCol: 2, type: "standard" },
    ],
  },
};

function availability(myHolds: { seatId: string; expiresAt: string }[]): AvailabilityResult {
  return {
    showtimeId: "show-1",
    soldSeatIds: [],
    heldSeatIds: myHolds.map((hold) => hold.seatId),
    myHolds,
    pollAfterMs: 3000,
    serverTime: "2026-12-27T12:00:05.000Z",
  };
}

function order(orderId: string): OrderResponse {
  return {
    orderId,
    showtimeId: "show-1",
    status: "pending_payment",
    subtotalCents: 1800,
    serviceFeeCents: 144,
    totalCents: 1944,
    currency: "USD",
    providerTxId: null,
    holdExpiresAt: "2026-12-27T12:10:00.000Z",
    seats: [
      { id: "s1", rowLabel: "F", seatNumber: 7 },
      { id: "s2", rowLabel: "F", seatNumber: 8 },
    ],
    showtime: {
      id: "show-1",
      screenId: "screen-1",
      startsAt: "2026-12-27T16:30:00.000Z",
      status: "scheduled",
    },
  };
}

function checkoutResponse(orderId: string): CheckoutResponse {
  return {
    orderId,
    status: "pending_payment",
    checkoutUrl: "https://checkout.example.test/order",
    subtotalCents: 1800,
    serviceFeeCents: 144,
    totalCents: 1944,
    currency: "USD",
    holdExpiresAt: "2026-12-27T12:10:00.000Z",
  };
}

describe("checkout start", () => {
  it("loads an existing order by id and never calls the create endpoint", async () => {
    const checkoutOrder = vi.fn(
      async (): Promise<CheckoutResponse> => {
        throw new Error("create must not be called");
      },
    );
    const fetchAvailability = vi.fn(
      async (): Promise<AvailabilityResult> => {
        throw new Error("availability must not be called");
      },
    );
    const fetchSeatMap = vi.fn(async () => SEAT_MAP);
    const getOrderSpy = vi.fn(async (id: string) => order(id));
    const onAttempt = vi.fn();

    const result = await startCheckout({
      showtimeId: "show-1",
      existingOrderId: "order-existing",
      paramSeatIds: [],
      idempotency: createIdempotencyStore(() => "key-fixed"),
      onAttempt,
      deps: {
        fetchSeatMap,
        fetchAvailability,
        getOrder: getOrderSpy,
        checkoutOrder,
      },
    });

    expect(result.mode).toBe("existing");
    expect(checkoutOrder).not.toHaveBeenCalled();
    expect(fetchAvailability).not.toHaveBeenCalled();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(getOrderSpy).toHaveBeenCalledWith("order-existing");
    expect(fetchSeatMap).toHaveBeenCalledWith("show-1");
  });

  it("creates a new order with a stable idempotency key for a fresh checkout", async () => {
    const nowMs = Date.parse("2026-12-27T12:00:00.000Z");
    const checkoutOrder = vi.fn(async () => checkoutResponse("order-new"));
    const getOrderSpy = vi.fn(async (id: string) => order(id));
    const onAttempt = vi.fn();
    const onServerOffset = vi.fn();

    const result = await startCheckout({
      showtimeId: "show-1",
      paramSeatIds: [],
      idempotency: createIdempotencyStore(() => "key-fixed"),
      now: () => nowMs,
      onAttempt,
      onServerOffset,
      deps: {
        fetchSeatMap: vi.fn(async () => SEAT_MAP),
        fetchAvailability: vi.fn(async () =>
          availability([
            { seatId: "s2", expiresAt: "2026-12-27T12:10:00.000Z" },
            { seatId: "s1", expiresAt: "2026-12-27T12:10:00.000Z" },
          ]),
        ),
        getOrder: getOrderSpy,
        checkoutOrder,
      },
    });

    expect(result.mode).toBe("created");
    expect(onAttempt).toHaveBeenCalledWith({
      seatIds: ["s2", "s1"],
      idempotencyKey: "key-fixed",
    });
    expect(checkoutOrder).toHaveBeenCalledWith({
      showtimeId: "show-1",
      seatIds: ["s2", "s1"],
      idempotencyKey: "key-fixed",
    });
    expect(getOrderSpy).toHaveBeenCalledWith("order-new");
    expect(onServerOffset).toHaveBeenCalledWith(5000);
  });

  it("returns hold_expired when there are no held seats", async () => {
    const checkoutOrder = vi.fn(async () => checkoutResponse("order-new"));

    const result = await startCheckout({
      showtimeId: "show-1",
      paramSeatIds: ["s1", "s2"],
      idempotency: createIdempotencyStore(() => "key-fixed"),
      now: () => Date.parse("2026-12-27T12:00:00.000Z"),
      deps: {
        fetchSeatMap: vi.fn(async () => SEAT_MAP),
        fetchAvailability: vi.fn(async () => availability([])),
        getOrder: vi.fn(async (id: string) => order(id)),
        checkoutOrder,
      },
    });

    expect(result.mode).toBe("hold_expired");
    expect(checkoutOrder).not.toHaveBeenCalled();
    if (result.mode === "hold_expired") {
      expect(result.seatIds).toEqual(["s1", "s2"]);
    }
  });
});
