export type WaitingRoomStatus = "admitted" | "queued" | "not_in_queue";

export interface WaitingRoomSnapshot {
  status: "admitted";
  admittedUntil: string;
}

export interface WaitingRoomQueuedSnapshot {
  status: "queued";
  position: number;
  estimatedWaitSeconds: number;
  pollAfterSeconds: number;
}

export interface WaitingRoomNotInQueueSnapshot {
  status: "not_in_queue";
}

export type WaitingRoomView =
  | WaitingRoomSnapshot
  | WaitingRoomQueuedSnapshot
  | WaitingRoomNotInQueueSnapshot;

export interface ShowtimeForWaitingRoom {
  id: string;
  status: "scheduled" | "cancelled";
  startsAt: Date;
}

export interface WaitingRoomRepository {
  findShowtime(showtimeId: string): Promise<ShowtimeForWaitingRoom | undefined>;
}

export type WaitingRoomStoreResult =
  | { status: "admitted"; admittedUntilMs: number }
  | { status: "queued"; position: number }
  | { status: "not_in_queue" };
