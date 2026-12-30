import { describe, expect, it } from "vitest";

import type { TicketItem, TicketList } from "../../api/types";
import { flattenTicketPages } from "./pagination";

function ticket(orderId: string): TicketItem {
  return {
    orderId,
    status: "paid",
    film: `Film ${orderId}`,
    posterUrl: null,
    cinema: "Cinema",
    screen: "Screen 1",
    startsAt: "2026-12-27T16:30:00.000Z",
    seats: [{ id: `${orderId}-seat`, rowLabel: "F", seatNumber: 7 }],
  };
}

function page(orderIds: string[], nextCursor: string | null = null): TicketList {
  return { tickets: orderIds.map(ticket), nextCursor };
}

describe("ticket cursor pagination flattening", () => {
  it("flattens pages in order without duplicates", () => {
    const pages = [
      page(["o1", "o2"], "cursor-1"),
      page(["o2", "o3"], "cursor-2"),
      page(["o4", "o1"]),
    ];
    expect(flattenTicketPages(pages).map((item) => item.orderId)).toEqual(["o1", "o2", "o3", "o4"]);
  });

  it("returns an empty list when there are no pages", () => {
    expect(flattenTicketPages([])).toEqual([]);
    expect(flattenTicketPages([page([])])).toEqual([]);
  });
});
