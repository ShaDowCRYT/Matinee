import { describe, expect, it } from "vitest";

import type { OrderResponse, TicketItem } from "../../api/types";
import { admitNumberWord, buildTicketViewModel, ticketQr, ticketStatusBadge } from "./viewModel";

const NOW = new Date("2026-12-27T12:00:00.000Z");

function order(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    orderId: "a1b2c3d4-e5f6-4789-8abc-def012345678",
    showtimeId: "show-1",
    status: "paid",
    subtotalCents: 1800,
    serviceFeeCents: 144,
    totalCents: 1944,
    currency: "USD",
    providerTxId: "tx-1",
    holdExpiresAt: "2026-12-27T16:40:00.000Z",
    seats: [
      { id: "s1", rowLabel: "F", seatNumber: 8 },
      { id: "s2", rowLabel: "F", seatNumber: 7 },
    ],
    showtime: {
      id: "show-1",
      screenId: "screen-1",
      startsAt: "2026-12-27T16:30:00.000Z",
      status: "scheduled",
    },
    ticketToken: "signed.token.value",
    ...overrides,
  };
}

function ticket(overrides: Partial<TicketItem> = {}): TicketItem {
  return {
    orderId: "a1b2c3d4-e5f6-4789-8abc-def012345678",
    status: "paid",
    film: "The Long Night Ahead",
    posterUrl: "https://example.test/poster.jpg",
    cinema: "Marigold, Lekki",
    screen: "Screen 1",
    startsAt: "2026-12-27T16:30:00.000Z",
    seats: [
      { id: "s1", rowLabel: "F", seatNumber: 8 },
      { id: "s2", rowLabel: "F", seatNumber: 7 },
    ],
    ticketToken: "signed.token.value",
    ...overrides,
  };
}

describe("ticket view model QR rules", () => {
  it("renders a QR only for a paid ticket that has a token", () => {
    expect(ticketQr({ status: "paid", token: "tok" })).toEqual({ value: "tok", dimmed: false });
    expect(ticketQr({ status: "paid", token: undefined })).toBeNull();
    expect(ticketQr({ status: "paid", token: "" })).toBeNull();
  });

  it("dims the QR for refund_pending and never renders it for refunded or other statuses", () => {
    expect(ticketQr({ status: "refund_pending", token: "tok" })).toEqual({
      value: "tok",
      dimmed: true,
    });
    expect(ticketQr({ status: "refunded", token: "tok" })).toBeNull();
    expect(ticketQr({ status: "pending_payment", token: "tok" })).toBeNull();
    expect(ticketQr({ status: "failed", token: "tok" })).toBeNull();
    expect(ticketQr({ status: "expired", token: "tok" })).toBeNull();
  });

  it("builds a paid ticket view model with QR, badge and date line", () => {
    const vm = buildTicketViewModel({ order: order(), ticket: ticket(), now: NOW });
    expect(vm.isTicket).toBe(true);
    expect(vm.badge).toEqual({ type: "paid", label: "Paid" });
    expect(vm.banner).toBeNull();
    expect(vm.qr).toEqual({ value: "signed.token.value", dimmed: false });
    expect(vm.film).toBe("The Long Night Ahead");
    expect(vm.dateLine).toBe("Today · 17:30");
    expect(vm.cinema).toBe("Marigold, Lekki");
    expect(vm.screen).toBe("Screen 1");
    expect(vm.seatLabels).toBe("F7, F8");
    expect(vm.admitWord).toBe("TWO");
    expect(vm.ref).toBe("A1B2C3D4");
  });

  it("adds the cancelled banner for refund_pending and uses a placeholder when the token is absent", () => {
    const vm = buildTicketViewModel({
      order: order({ status: "refund_pending", ticketToken: undefined }),
      ticket: ticket({ status: "refund_pending", ticketToken: undefined }),
      now: NOW,
    });
    expect(vm.badge).toEqual({ type: "cancelled", label: "Cancelled" });
    expect(vm.banner).toBe("This showing was cancelled. Your refund is on its way.");
    expect(vm.qr).toBeNull();
    expect(vm.qrPlaceholder).toBe(true);
  });

  it("shows no QR and a refunded badge for refunded tickets", () => {
    const vm = buildTicketViewModel({
      order: order({ status: "refunded", ticketToken: undefined }),
      ticket: ticket({ status: "refunded", ticketToken: undefined }),
      now: NOW,
    });
    expect(vm.status).toBe("refunded");
    expect(vm.badge).toEqual({ type: "refunded", label: "Refunded" });
    expect(vm.qr).toBeNull();
    expect(vm.qrPlaceholder).toBe(false);
    expect(ticketStatusBadge("paid")).toEqual({ type: "paid", label: "Paid" });
    expect(ticketStatusBadge("pending_payment")).toBeNull();
  });

  it("spells admit counts and formats other dates relative to the injected clock", () => {
    expect(admitNumberWord(1)).toBe("ONE");
    expect(admitNumberWord(8)).toBe("EIGHT");
    expect(admitNumberWord(12)).toBe("12");
    const vm = buildTicketViewModel({
      order: order({
        showtime: {
          id: "show-1",
          screenId: "screen-1",
          startsAt: "2026-12-28T16:30:00.000Z",
          status: "scheduled",
        },
      }),
      ticket: ticket({ startsAt: "2026-12-28T16:30:00.000Z" }),
      now: NOW,
    });
    expect(vm.dateLine).toBe("MON 28 · 17:30");
  });
});
