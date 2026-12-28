import type { MyHold, SeatLayoutSeat } from "../../api/types";
import type { SeatItem, SeatStates } from "../../components/SeatMap/types";

export type SeatStateValue = "available" | "held" | "heldByMe" | "sold";

export function buildSeatItems(seats: SeatLayoutSeat[]): SeatItem[] {
  return seats.map((s) => ({
    id: s.id,
    rowLabel: s.rowLabel,
    seatNumber: s.seatNumber,
    gridRow: s.gridRow,
    gridCol: s.gridCol,
    type: s.type,
  }));
}

export function buildSeatStateMap(input: {
  soldSeatIds: string[];
  heldSeatIds: string[];
  myHolds: MyHold[];
}): SeatStates {
  const map: SeatStates = {};
  // sold beats held
  for (const id of input.heldSeatIds) map[id] = "held";
  for (const id of input.soldSeatIds) map[id] = "sold";
  for (const h of input.myHolds) {
    if (map[h.seatId] !== "sold") map[h.seatId] = "heldByMe";
  }
  return map;
}

export function selectedIdsFromMyHolds(myHolds: MyHold[]): string[] {
  return myHolds.map((h) => h.seatId);
}

export function earliestExpiresAt(myHolds: MyHold[]): string | null {
  if (myHolds.length === 0) return null;
  let earliest = myHolds[0]!.expiresAt;
  for (const h of myHolds) {
    if (Date.parse(h.expiresAt) < Date.parse(earliest)) earliest = h.expiresAt;
  }
  return earliest;
}

export function compressSeatLabels(
  seatIds: string[],
  seatById: Record<string, { rowLabel: string; seatNumber: number } | undefined>,
): string {
  const seats = seatIds
    .map((id) => seatById[id])
    .filter((s): s is { rowLabel: string; seatNumber: number } => Boolean(s))
    .sort((a, b) => a.rowLabel.localeCompare(b.rowLabel) || a.seatNumber - b.seatNumber);
  if (seats.length === 0) return "";

  type Run = { row: string; start: number; end: number };
  const runs: Run[] = [];
  for (const seat of seats) {
    const last = runs[runs.length - 1];
    if (last && last.row === seat.rowLabel && seat.seatNumber === last.end + 1) {
      last.end = seat.seatNumber;
    } else {
      runs.push({ row: seat.rowLabel, start: seat.seatNumber, end: seat.seatNumber });
    }
  }
  return runs
    .map((r) => (r.start === r.end ? `${r.row}${r.start}` : `${r.row}${r.start} – ${r.row}${r.end}`))
    .join(", ");
}

export type OptimisticOutcome =
  | "confirm"
  | "rollback";

export function holdErrorOutcome(code: string): {
  outcome: OptimisticOutcome;
  kind: "seat-taken" | "limit" | "not-admitted" | "unavailable" | "rate-limited" | "generic";
} {
  if (code === "SEAT_TAKEN" || code === "SEAT_SOLD") return { outcome: "rollback", kind: "seat-taken" };
  if (code === "HOLD_LIMIT") return { outcome: "rollback", kind: "limit" };
  if (code === "NOT_ADMITTED") return { outcome: "rollback", kind: "not-admitted" };
  if (code === "HOLDS_UNAVAILABLE" || code === "SERVER_BUSY") return { outcome: "rollback", kind: "unavailable" };
  if (code === "RATE_LIMITED") return { outcome: "rollback", kind: "rate-limited" };
  return { outcome: "rollback", kind: "generic" };
}

export function waitingRoomProgress(input: { initialPosition: number | null; position: number }): number {
  const { initialPosition, position } = input;
  if (!initialPosition || initialPosition <= 0) return 0;
  const value = (initialPosition - position) / initialPosition;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function formatEstimatedWait(estimatedWaitSeconds: number): string {
  if (estimatedWaitSeconds < 60) return "Less than a minute left.";
  const minutes = Math.ceil(estimatedWaitSeconds / 60);
  return `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} left.`;
}
