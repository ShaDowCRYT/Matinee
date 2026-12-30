import type { TicketItem, TicketList } from "../../api/types";

export function flattenTicketPages(pages: readonly TicketList[]): TicketItem[] {
  const seen = new Set<string>();
  const out: TicketItem[] = [];
  for (const page of pages) {
    for (const ticket of page.tickets) {
      if (seen.has(ticket.orderId)) continue;
      seen.add(ticket.orderId);
      out.push(ticket);
    }
  }
  return out;
}
