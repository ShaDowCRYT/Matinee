import { describe, expect, it } from "vitest";

import { ApiError, NetworkError, TimeoutError } from "../../api/errors";
import {
  canRetryWithSameKey,
  checkoutErrorPhase,
  checkoutOrderTarget,
  checkoutSignature,
  confirmingSteps,
  formatSeatList,
  holdExpiredBody,
  INCOMPLETE_PAYMENT_COPY,
  labelsForSeatIds,
  orderStatusToScreen,
  parseSeatIdsParam,
  PAYMENT_PROVIDER_BUSY_COPY,
  seatLabels,
  shortOrderRef,
} from "./logic";

describe("order status to screen mapper", () => {
  it("maps every order status to a screen target", () => {
    expect(orderStatusToScreen("pending_payment")).toBe("confirming");
    expect(orderStatusToScreen("paid")).toBe("ticket");
    expect(orderStatusToScreen("failed")).toBe("failed");
    expect(orderStatusToScreen("expired")).toBe("hold_expired");
    expect(orderStatusToScreen("refund_pending")).toBe("refund");
    expect(orderStatusToScreen("refunded")).toBe("refund");
  });

  it("maps every order status to a checkout target", () => {
    expect(checkoutOrderTarget("pending_payment")).toBe("checkout");
    expect(checkoutOrderTarget("paid")).toBe("ticket");
    expect(checkoutOrderTarget("failed")).toBe("failed");
    expect(checkoutOrderTarget("expired")).toBe("expired");
    expect(checkoutOrderTarget("refund_pending")).toBe("refund");
    expect(checkoutOrderTarget("refunded")).toBe("refund");
  });

  it("moves confirming steps with the order status", () => {
    expect(confirmingSteps("pending_payment").map((step) => step.state)).toEqual([
      "done",
      "active",
      "pending",
    ]);
    expect(confirmingSteps("paid").map((step) => step.state)).toEqual(["done", "done", "done"]);
    expect(confirmingSteps("failed").map((step) => step.state)).toEqual(["done", "error", "pending"]);
    expect(confirmingSteps("refund_pending").map((step) => step.state)).toEqual([
      "done",
      "done",
      "error",
    ]);
    expect(confirmingSteps("refunded").map((step) => step.state)).toEqual(["done", "done", "error"]);
  });
});

describe("checkout error classification", () => {
  it("maps checkout error codes to the designed phases", () => {
    expect(checkoutErrorPhase(new ApiError(409, "HOLD_EXPIRED"))).toBe("hold_expired");
    expect(checkoutErrorPhase(new ApiError(409, "ORDER_IN_PROGRESS"))).toBe("order_in_progress");
    expect(checkoutErrorPhase(new ApiError(502, "PAYMENT_PROVIDER_UNAVAILABLE"))).toBe(
      "provider_unavailable",
    );
    expect(checkoutErrorPhase(new ApiError(503, "SERVER_BUSY"))).toBe("busy");
    expect(checkoutErrorPhase(new ApiError(503, "HOLDS_UNAVAILABLE"))).toBe("busy");
    expect(checkoutErrorPhase(new ApiError(429, "RATE_LIMITED"))).toBe("busy");
    expect(checkoutErrorPhase(new NetworkError())).toBe("offline");
    expect(checkoutErrorPhase(new TimeoutError())).toBe("offline");
    expect(checkoutErrorPhase(new ApiError(409, "SHOWTIME_CANCELLED"))).toBe("error");
  });

  it("retries with the same key only for network errors and timeouts", () => {
    expect(canRetryWithSameKey("offline")).toBe(true);
    expect(canRetryWithSameKey("provider_unavailable")).toBe(false);
    expect(canRetryWithSameKey("busy")).toBe(false);
    expect(canRetryWithSameKey("error")).toBe(false);
    expect(canRetryWithSameKey("hold_expired")).toBe(false);
    expect(canRetryWithSameKey("order_in_progress")).toBe(false);
  });

  it("uses the provider unavailable and incomplete payment copy", () => {
    expect(PAYMENT_PROVIDER_BUSY_COPY).toBe(
      "Payments are busy right now. Your seats were released and you have not been charged.",
    );
    expect(INCOMPLETE_PAYMENT_COPY).toBe(
      "We have not received a payment yet. If you did pay, give it a minute: your ticket will appear in My tickets.",
    );
  });
});

describe("checkout and seat formatting helpers", () => {
  it("formats short order refs and seat labels in row order", () => {
    expect(shortOrderRef("a1b2c3d4-e5f6-4789-8abc-def012345678")).toBe("A1B2C3D4");
    expect(
      seatLabels([
        { id: "2", rowLabel: "F", seatNumber: 8 },
        { id: "1", rowLabel: "F", seatNumber: 7 },
        { id: "3", rowLabel: "G", seatNumber: 2 },
      ]),
    ).toBe("F7, F8, G2");
  });

  it("formats released seat lists and the hold expired body", () => {
    expect(formatSeatList([])).toBe("");
    expect(formatSeatList(["F7"])).toBe("F7");
    expect(formatSeatList(["F7", "F8"])).toBe("F7 and F8");
    expect(formatSeatList(["F7", "F8", "F9"])).toBe("F7, F8 and F9");
    expect(holdExpiredBody(["F7", "F8"])).toBe(
      "We released seats F7 and F8 so other people can book them. You have not been charged.",
    );
    expect(holdExpiredBody([])).toBe(
      "We released your seats so other people can book them. You have not been charged.",
    );
  });

  it("parses seat id params, builds a canonical signature and resolves labels from the layout", () => {
    expect(parseSeatIdsParam(undefined)).toEqual([]);
    expect(parseSeatIdsParam(" b, a ,, b ")).toEqual(["b", "a"]);
    expect(checkoutSignature("show-1", ["b", "a"])).toBe(checkoutSignature("show-1", ["a", "b"]));
    expect(checkoutSignature("show-1", ["a", "b"])).not.toBe(checkoutSignature("show-1", ["a", "c"]));
    expect(
      labelsForSeatIds(
        ["s2", "s1", "missing"],
        [
          { id: "s1", rowLabel: "F", seatNumber: 7, gridRow: 1, gridCol: 1, type: "standard" },
          { id: "s2", rowLabel: "F", seatNumber: 8, gridRow: 1, gridCol: 2, type: "standard" },
        ],
      ),
    ).toEqual(["F7", "F8"]);
  });
});
