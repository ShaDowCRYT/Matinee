export interface ShowtimeForHold {
  id: string;
  screenId: string;
  status: "scheduled" | "cancelled";
  startsAt: Date;
}

export interface SeatForHold {
  id: string;
  screenId: string;
}

export interface SeatLayoutForAvailability {
  seatIds: string[];
}

export interface HoldsRepository {
  findShowtime(showtimeId: string): Promise<ShowtimeForHold | undefined>;
  findSeat(seatId: string): Promise<SeatForHold | undefined>;
  isSeatSold(showtimeId: string, seatId: string): Promise<boolean>;
  listSoldSeatIds(showtimeId: string): Promise<string[]>;
  getScreenLayoutForShowtime(screenId: string): Promise<SeatLayoutForAvailability | undefined>;
}

export interface AdmissionDecision {
  admitted: boolean;
}

export interface AdmissionChecker {
  check(userId: string, showtimeId: string): Promise<AdmissionDecision>;
  refresh?(userId: string, showtimeId: string): Promise<void>;
}

export type HoldOutcome =
  | "OK"
  | "ALREADY_YOURS"
  | "TAKEN"
  | "HOLD_LIMIT"
  | "NOT_ADMITTED"
  | "NOT_OWNER"
  | "SEAT_SOLD"
  | "UNAVAILABLE";
