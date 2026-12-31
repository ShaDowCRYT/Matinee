export interface RefundableOrder {
  orderId: string;
  userId: string;
  providerTxId: string;
  amountCents: number;
  currency: string;
}

export interface FailedOrder {
  orderId: string;
  userId: string;
  seatIds: string[];
}

export interface ShowtimeCancellationResult {
  showtimeId: string;
  newlyCancelled: boolean;
  screenId: string;
  tmdbId: number;
  cinemaId: string;
  startsAt: Date;
  refundableOrders: RefundableOrder[];
  failedOrders: FailedOrder[];
}

export interface CancellationResponse {
  showtimeId: string;
  status: "cancelled";
  refundCount: number;
}

export interface CancellationLogContext {
  adminUserId?: string;
  requestId?: string;
}

export interface AdminRepository {
  cancelShowtime(
    showtimeId: string,
    context?: CancellationLogContext,
  ): Promise<ShowtimeCancellationResult | undefined>;
  orderExists?(orderId: string): Promise<boolean>;
}
