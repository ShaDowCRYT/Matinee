import { ApiError, NetworkError, TimeoutError, mapApiError } from "../../api/errors";
import type {
  OrderSeatSummary,
  OrderStatus,
  SeatLayoutSeat,
  TicketSeat,
} from "../../api/types";

export const PAYMENT_PROVIDER_BUSY_COPY =
  "Payments are busy right now. Your seats were released and you have not been charged.";
export const INCOMPLETE_PAYMENT_COPY =
  "We have not received a payment yet. If you did pay, give it a minute: your ticket will appear in My tickets.";
export const RELEASE_CONFIRM_TITLE = "Release your seats?";
export const RELEASE_CONFIRM_BODY = "If you already paid, do not release. Wait for your ticket.";

export type OrderScreenTarget =
  | "confirming"
  | "ticket"
  | "failed"
  | "hold_expired"
  | "refund";

export function orderStatusToScreen(status: OrderStatus): OrderScreenTarget {
  if (status === "pending_payment") return "confirming";
  if (status === "paid") return "ticket";
  if (status === "failed") return "failed";
  if (status === "expired") return "hold_expired";
  return "refund";
}

export type CheckoutOrderTarget = "checkout" | "ticket" | "failed" | "expired" | "refund";

export function checkoutOrderTarget(status: OrderStatus): CheckoutOrderTarget {
  if (status === "pending_payment") return "checkout";
  if (status === "paid") return "ticket";
  if (status === "failed") return "failed";
  if (status === "expired") return "expired";
  return "refund";
}

export type ConfirmingStepState = "done" | "active" | "pending" | "error";
export type ConfirmingStep = {
  label: string;
  state: ConfirmingStepState;
};

const STEP_LABELS = [
  "Payment sent to Flutterwave",
  "Checking the amount and reference",
  "Issuing your ticket",
] as const;

export function confirmingSteps(status: OrderStatus): ConfirmingStep[] {
  if (status === "paid") {
    return STEP_LABELS.map((label) => ({ label, state: "done" }));
  }
  if (status === "failed") {
    return [
      { label: STEP_LABELS[0], state: "done" },
      { label: STEP_LABELS[1], state: "error" },
      { label: STEP_LABELS[2], state: "pending" },
    ];
  }
  if (status === "refund_pending" || status === "refunded") {
    return [
      { label: STEP_LABELS[0], state: "done" },
      { label: STEP_LABELS[1], state: "done" },
      { label: STEP_LABELS[2], state: "error" },
    ];
  }
  return [
    { label: STEP_LABELS[0], state: "done" },
    { label: STEP_LABELS[1], state: "active" },
    { label: STEP_LABELS[2], state: "pending" },
  ];
}

export type CheckoutErrorPhase =
  | "hold_expired"
  | "order_in_progress"
  | "provider_unavailable"
  | "offline"
  | "busy"
  | "error";

export function canRetryWithSameKey(phase: CheckoutErrorPhase): boolean {
  return phase === "offline";
}

export function checkoutErrorPhase(error: unknown): CheckoutErrorPhase {
  if (error instanceof NetworkError || error instanceof TimeoutError) {
    return "offline";
  }
  if (error instanceof ApiError) {
    if (error.code === "HOLD_EXPIRED") return "hold_expired";
    if (error.code === "ORDER_IN_PROGRESS") return "order_in_progress";
    if (error.code === "PAYMENT_PROVIDER_UNAVAILABLE") return "provider_unavailable";
    const mapped = mapApiError(error);
    if (mapped.kind === "busy") return "busy";
    if (mapped.kind === "offline") return "offline";
  }
  return "error";
}

export function shortOrderRef(orderId: string): string {
  return orderId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
}

export function seatLabels(seats: readonly (OrderSeatSummary | TicketSeat)[]): string {
  return [...seats]
    .sort((a, b) => a.rowLabel.localeCompare(b.rowLabel) || a.seatNumber - b.seatNumber)
    .map((seat) => `${seat.rowLabel}${seat.seatNumber}`)
    .join(", ");
}

export function seatLabelList(seats: readonly (OrderSeatSummary | TicketSeat)[]): string[] {
  return [...seats]
    .sort((a, b) => a.rowLabel.localeCompare(b.rowLabel) || a.seatNumber - b.seatNumber)
    .map((seat) => `${seat.rowLabel}${seat.seatNumber}`);
}

export function formatSeatList(labels: readonly string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function holdExpiredBody(labels: readonly string[]): string {
  if (labels.length === 0) {
    return "We released your seats so other people can book them. You have not been charged.";
  }
  return `We released seats ${formatSeatList(labels)} so other people can book them. You have not been charged.`;
}

export function parseSeatIdsParam(value: string | undefined): string[] {
  if (typeof value !== "string") return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value.split(",")) {
    const id = raw.trim();
    if (id.length > 0 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function checkoutSignature(showtimeId: string, seatIds: readonly string[]): string {
  return `${showtimeId}:${[...seatIds].sort().join(",")}`;
}

export function labelsForSeatIds(
  seatIds: readonly string[],
  layoutSeats: readonly SeatLayoutSeat[],
): string[] {
  const byId = new Map<string, SeatLayoutSeat>();
  for (const seat of layoutSeats) byId.set(seat.id, seat);
  const found: OrderSeatSummary[] = [];
  for (const id of seatIds) {
    const seat = byId.get(id);
    if (seat !== undefined) {
      found.push({ id: seat.id, rowLabel: seat.rowLabel, seatNumber: seat.seatNumber });
    }
  }
  return seatLabelList(found);
}
