import { describe, expect, it } from "vitest";

import type { TicketItem } from "../../api/types";
import { buildTicketRows, groupUpcomingTickets } from "./sections";

const NOW = new Date("2026-12-27T12:00:00.000Z");

function ticket(orderId: string, startsAt: string): TicketItem {
  return {
    orderId,
    status: "paid",
    film: `Film ${orderId}`,
    posterUrl: null,
    cinema: "Cinema",
    screen: "Screen 1",
    startsAt,
    seats: [{ id: `${orderId}-seat`, rowLabel: "F", seatNumber: 7 }],
  };
}

describe("ticket sections", () => {
  it("splits upcoming tickets into tonight and later using the injected clock", () => {
    const tickets = [
      ticket("tonight-1", "2026-12-27T16:30:00.000Z"),
      ticket("later-1", "2026-12-28T16:30:00.000Z"),
      ticket("tonight-2", "2026-12-27T19:00:00.000Z"),
    ];
    const groups = groupUpcomingTickets(tickets, NOW);
    expect(groups.tonight.map((item) => item.orderId)).toEqual(["tonight-1", "tonight-2"]);
    expect(groups.later.map((item) => item.orderId)).toEqual(["later-1"]);

    const rows = buildTicketRows(tickets, "upcoming", NOW);
    expect(rows.map((row) => (row.kind === "header" ? row.label : row.ticket.orderId))).toEqual([
      "TONIGHT",
      "tonight-1",
      "tonight-2",
      "LATER",
      "later-1",
    ]);
  });

  it("omits empty sections and adds no headers for past tickets", () => {
    const rows = buildTicketRows(
      [ticket("later-1", "2026-12-28T16:30:00.000Z")],
      "upcoming",
      NOW,
    );
    expect(rows.map((row) => (row.kind === "header" ? row.label : row.ticket.orderId))).toEqual([
      "LATER",
      "later-1",
    ]);

    const pastRows = buildTicketRows(
      [ticket("past-1", "2026-12-20T16:30:00.000Z")],
      "past",
      NOW,
    );
    expect(pastRows).toHaveLength(1);
    expect(pastRows[0]?.kind).toBe("ticket");
  });
});
