import { apiFetch } from "../../api/client";
import { readApiFailure } from "../../api/errors";
import type {
  FetchLike,
  TicketItem,
  TicketList,
  TicketStatusFilter,
} from "../../api/types";

export async function fetchTickets(
  input: { when: TicketStatusFilter; cursor?: string | null },
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<TicketList> {
  let path = `/me/tickets?when=${encodeURIComponent(input.when)}`;
  if (input.cursor) {
    path += `&cursor=${encodeURIComponent(input.cursor)}`;
  }
  const response = await fetcher(path, { method: "GET", auth: "required", signal } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "GET");
  return (await response.json()) as TicketList;
}

export async function fetchTicketById(
  orderId: string,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<TicketItem | null> {
  for (const when of ["upcoming", "past"] as const) {
    const page = await fetchTickets({ when }, fetcher, signal);
    const match = page.tickets.find((ticket) => ticket.orderId === orderId);
    if (match !== undefined) return match;
  }
  return null;
}
