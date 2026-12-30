import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";

import type {
  OrderResponse,
  TicketItem,
  TicketList,
  TicketStatusFilter,
} from "../../api/types";
import { getOrder } from "../orders/api";
import { fetchTicketById, fetchTickets } from "./api";

export const ticketKeys = {
  all: ["tickets"] as const,
  list: (when: TicketStatusFilter) => ["tickets", "list", when] as const,
  detail: (orderId: string) => ["tickets", "detail", orderId] as const,
};

export function findTicketInCache(queryClient: QueryClient, orderId: string): TicketItem | null {
  for (const when of ["upcoming", "past"] as const) {
    const data = queryClient.getQueryData<InfiniteData<TicketList>>(ticketKeys.list(when));
    if (!data) continue;
    for (const page of data.pages) {
      const found = page.tickets.find((ticket) => ticket.orderId === orderId);
      if (found) return found;
    }
  }
  return null;
}

export function useTicketsList(when: TicketStatusFilter, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ticketKeys.list(when),
    queryFn: ({ pageParam, signal }) => fetchTickets({ when, cursor: pageParam }, undefined, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
    staleTime: 0,
  });
}

export function useTicketDetail(orderId: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ticketKeys.detail(orderId ?? ""),
    queryFn: async ({ signal }) => {
      const id = orderId!;
      const cached = findTicketInCache(queryClient, id);
      const [order, ticket] = await Promise.all([
        getOrder(id, undefined, signal),
        cached ? Promise.resolve(cached) : fetchTicketById(id, undefined, signal).catch(() => null),
      ]);
      return { order, ticket } as { order: OrderResponse; ticket: TicketItem | null };
    },
    enabled: Boolean(orderId),
    staleTime: 0,
    retry: 1,
  });
}
