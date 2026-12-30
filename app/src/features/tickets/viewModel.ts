import type { BadgeType } from "../../components/Badge/types";
import type {
  OrderResponse,
  OrderSeatSummary,
  TicketItem,
  TicketSeat,
} from "../../api/types";
import { formatShowtimeDateLabel } from "../../lib/format";
import { seatLabelList, shortOrderRef } from "../orders/logic";

export type TicketQr = {
  value: string;
  dimmed: boolean;
};

export function ticketQr(input: { status: string; token?: string | null }): TicketQr | null {
  if (!input.token) return null;
  if (input.status === "paid") return { value: input.token, dimmed: false };
  if (input.status === "refund_pending") return { value: input.token, dimmed: true };
  return null;
}

export function ticketStatusBadge(status: string): { type: BadgeType; label: string } | null {
  if (status === "paid") return { type: "paid", label: "Paid" };
  if (status === "refund_pending") return { type: "cancelled", label: "Cancelled" };
  if (status === "refunded") return { type: "refunded", label: "Refunded" };
  return null;
}

export function ticketStatusNote(status: string): string | null {
  if (status === "refund_pending") return "Showtime cancelled. Your refund is on its way.";
  if (status === "refunded") return "Showtime cancelled. Your refund has been issued.";
  return null;
}

const NUMBER_WORDS = [
  "ZERO",
  "ONE",
  "TWO",
  "THREE",
  "FOUR",
  "FIVE",
  "SIX",
  "SEVEN",
  "EIGHT",
] as const;

export function admitNumberWord(count: number): string {
  if (Number.isInteger(count) && count >= 0 && count < NUMBER_WORDS.length) {
    return NUMBER_WORDS[count]!;
  }
  return String(count);
}

export function isTicketStatus(status: string): boolean {
  return status === "paid" || status === "refund_pending" || status === "refunded";
}

export type TicketViewModel = {
  status: string;
  isTicket: boolean;
  badge: { type: BadgeType; label: string } | null;
  banner: string | null;
  qr: TicketQr | null;
  qrPlaceholder: boolean;
  film: string;
  posterUrl: string | null;
  startsAt: string;
  dateLine: string;
  cinema: string;
  screen: string;
  seatLabels: string;
  seatCount: number;
  admitWord: string;
  ref: string;
  totalCents: number | null;
  currency: string;
};

export function buildTicketViewModel(input: {
  order: OrderResponse | null;
  ticket: TicketItem | null;
  now?: Date;
}): TicketViewModel {
  const { order, ticket } = input;
  const status = order?.status ?? ticket?.status ?? "pending_payment";
  const token = order?.ticketToken ?? ticket?.ticketToken ?? null;
  const seats: (TicketSeat | OrderSeatSummary)[] = ticket?.seats ?? order?.seats ?? [];
  const startsAt = order?.showtime.startsAt ?? ticket?.startsAt ?? "";
  const qr = ticketQr({ status, token });
  const ticketLike = isTicketStatus(status);
  return {
    status,
    isTicket: ticketLike,
    badge: ticketStatusBadge(status),
    banner: status === "refund_pending" ? "This showing was cancelled. Your refund is on its way." : null,
    qr,
    qrPlaceholder: ticketLike && qr === null && status !== "refunded",
    film: ticket?.film ?? "Your ticket",
    posterUrl: ticket?.posterUrl ?? null,
    startsAt,
    dateLine: startsAt ? formatShowtimeDateLabel(startsAt, input.now) : "",
    cinema: ticket?.cinema ?? "",
    screen: ticket?.screen ?? "",
    seatLabels: seatLabelList(seats).join(", "),
    seatCount: seats.length,
    admitWord: admitNumberWord(seats.length),
    ref: shortOrderRef(order?.orderId ?? ticket?.orderId ?? ""),
    totalCents: order?.totalCents ?? null,
    currency: order?.currency ?? "USD",
  };
}
