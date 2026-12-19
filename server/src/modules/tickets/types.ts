export type TicketOrderStatus = "paid" | "refund_pending" | "refunded";
export type TicketStatusFilter = "upcoming" | "past";
export type TicketVerifyReason =
  | "INVALID_TOKEN"
  | "EXPIRED_TOKEN"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_PAID"
  | "SHOWTIME_CANCELLED";

export interface TicketSeat {
  id: string;
  rowLabel: string;
  seatNumber: number;
}

export interface TicketShowtime {
  id: string;
  startsAt: Date;
  status: "scheduled" | "cancelled";
  movieTitle: string;
  posterUrl: string | null;
  cinemaName: string;
  cinemaArea: string;
  screenName: string;
}

export interface TicketRecord {
  orderId: string;
  status: TicketOrderStatus;
  totalCents: number;
  currency: string;
  createdAt: Date;
  seats: TicketSeat[];
  showtime: TicketShowtime;
}

export interface TicketResponse {
  orderId: string;
  status: TicketOrderStatus;
  film: string;
  posterUrl: string | null;
  cinema: string;
  screen: string;
  startsAt: string;
  seats: TicketSeat[];
  ticketToken?: string;
}

export interface TicketCursor {
  createdAt: Date;
  id: string;
}

export interface TicketListInput {
  userId: string;
  when: TicketStatusFilter;
  cursor?: TicketCursor;
  limit: number;
  now: Date;
}

export interface TicketList {
  tickets: TicketResponse[];
  nextCursor: string | null;
}

export interface TicketVerificationResponse {
  valid: boolean;
  reason: TicketVerifyReason | null;
  film: string | null;
  startsAt: string | null;
  cinema: string | null;
  screen: string | null;
  seats: TicketSeat[];
}

export interface TicketsRepository {
  listForUser(input: TicketListInput): Promise<TicketRecord[]>;
  findById(orderId: string): Promise<TicketRecord | undefined>;
}
