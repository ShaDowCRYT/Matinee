import type { TicketItem, TicketStatusFilter } from "../../api/types";
import { lagosDateKey } from "../../lib/format";

export type TicketHeaderRow = {
  kind: "header";
  key: string;
  label: string;
  tone: "accent" | "secondary";
};

export type TicketItemRow = {
  kind: "ticket";
  key: string;
  ticket: TicketItem;
};

export type TicketRow = TicketHeaderRow | TicketItemRow;

export function groupUpcomingTickets(
  tickets: readonly TicketItem[],
  now: Date,
): { tonight: TicketItem[]; later: TicketItem[] } {
  const today = lagosDateKey(now);
  const tonight: TicketItem[] = [];
  const later: TicketItem[] = [];
  for (const ticket of tickets) {
    if (lagosDateKey(ticket.startsAt) === today) {
      tonight.push(ticket);
    } else {
      later.push(ticket);
    }
  }
  return { tonight, later };
}

export function buildTicketRows(
  tickets: readonly TicketItem[],
  when: TicketStatusFilter,
  now: Date,
): TicketRow[] {
  if (when === "past") {
    return tickets.map((ticket) => ({ kind: "ticket", key: ticket.orderId, ticket }));
  }
  const { tonight, later } = groupUpcomingTickets(tickets, now);
  const rows: TicketRow[] = [];
  if (tonight.length > 0) {
    rows.push({ kind: "header", key: "header-tonight", label: "TONIGHT", tone: "accent" });
    for (const ticket of tonight) {
      rows.push({ kind: "ticket", key: ticket.orderId, ticket });
    }
  }
  if (later.length > 0) {
    rows.push({ kind: "header", key: "header-later", label: "LATER", tone: "secondary" });
    for (const ticket of later) {
      rows.push({ kind: "ticket", key: ticket.orderId, ticket });
    }
  }
  return rows;
}
