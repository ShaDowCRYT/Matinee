export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "failed"
  | "expired"
  | "refund_pending"
  | "refunded";

export interface ShowtimeForOrder {
  id: string;
  screenId: string;
  status: "scheduled" | "cancelled";
  startsAt: Date;
  priceCents: number;
  currency: string;
}

export interface SeatForOrder {
  id: string;
  screenId: string;
  rowLabel: string;
  seatNumber: number;
}

export interface OrderSeatSummary {
  id: string;
  rowLabel: string;
  seatNumber: number;
}

export interface OrderShowtimeSummary {
  id: string;
  screenId: string;
  startsAt: Date;
  status: "scheduled" | "cancelled";
}

export interface OrderRecord {
  id: string;
  userId: string;
  showtimeId: string;
  status: OrderStatus;
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  providerTxId: string | null;
  holdExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  seatIds: string[];
  seats: OrderSeatSummary[];
  showtime?: OrderShowtimeSummary;
}

export interface CreateOrderInput {
  id: string;
  userId: string;
  showtimeId: string;
  seatIds: readonly string[];
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  holdExpiresAt: Date;
  requestId?: string;
}

export interface CheckoutResponse {
  orderId: string;
  status: "pending_payment";
  checkoutUrl: string;
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  holdExpiresAt: string;
}

export interface OrderResponse {
  orderId: string;
  showtimeId: string;
  status: OrderStatus;
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  providerTxId: string | null;
  holdExpiresAt: string;
  seats: OrderSeatSummary[];
  showtime: {
    id: string;
    screenId: string;
    startsAt: string;
    status: "scheduled" | "cancelled";
  };
  ticketToken?: string;
}

export interface ExpirableOrder {
  id: string;
  userId: string;
  showtimeId: string;
  status: OrderStatus;
  holdExpiresAt: Date;
  seatIds: string[];
}

export interface OrdersRepository {
  findShowtime(showtimeId: string): Promise<ShowtimeForOrder | undefined>;
  findSeats(seatIds: readonly string[]): Promise<SeatForOrder[]>;
  listSoldSeatIds(showtimeId: string): Promise<string[]>;
  hasOpenOrder(userId: string, showtimeId: string): Promise<boolean>;
  createOrder(input: CreateOrderInput): Promise<OrderRecord>;
  findOrderForUser(orderId: string, userId: string): Promise<OrderRecord | undefined>;
  findOrderById(orderId: string): Promise<OrderRecord | undefined>;
  markOrderFailed(orderId: string): Promise<OrderRecord | undefined>;
  markOrderExpired(orderId: string, now: Date): Promise<OrderRecord | undefined>;
  listExpiredPendingOrders(now: Date, limit: number): Promise<ExpirableOrder[]>;
}
