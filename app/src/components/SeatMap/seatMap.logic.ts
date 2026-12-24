import type { SeatGrid, SeatItem, SeatState } from "./types";

export function buildSeatGrid(seats: SeatItem[]): SeatGrid {
  const rowsSorted = [...new Set(seats.map((s) => s.rowLabel))].sort();
  const maxCol = Math.max(0, ...seats.map((s) => s.gridCol));
  const cols = maxCol + 1;
  const occupiedCols = new Set<number>();
  for (const s of seats) occupiedCols.add(s.gridCol);
  const aisleAfterCols: number[] = [];
  for (let c = 0; c < cols - 1; c++) {
    if (!occupiedCols.has(c) && occupiedCols.has(c - 1) && occupiedCols.has(c + 1)) aisleAfterCols.push(c - 1);
  }

  const cellsByRow: Record<string, (SeatItem | null)[]> = {};
  for (const row of rowsSorted) {
    cellsByRow[row] = Array.from({ length: cols }, () => null);
  }
  for (const seat of seats) {
    const row = cellsByRow[seat.rowLabel];
    if (!row) continue;
    row[seat.gridCol] = seat;
  }

  return { rows: rowsSorted, cols, cellsByRow, aisleAfterCols };
}

export function seatLabel(seat: SeatItem, state: SeatState | "selected" | "available"): string {
  const wheelchair = seat.type === "wheelchair" ? ", wheelchair space" : "";
  const readable = state === "heldByMe" || state === "selected" ? "selected" : state;
  return `Row ${seat.rowLabel}, seat ${seat.seatNumber}${wheelchair}, ${readable}`;
}

export function nextSelection(selectedIds: string[], seatId: string, max: number): string[] {
  if (selectedIds.includes(seatId)) return selectedIds.filter((id) => id !== seatId);
  if (selectedIds.length >= max) return selectedIds;
  return [...selectedIds, seatId];
}

export function makeLargeSeatFixture(): SeatItem[] {
  const rows = Array.from({ length: 16 }, (_, i) => String.fromCharCode(65 + i));
  const aisleCols = new Set([4, 19]);
  const seats: SeatItem[] = [];
  for (let r = 0; r < rows.length; r++) {
    const rowLabel = rows[r];
    let seatNumber = 0;
    for (let c = 0; c < 24; c++) {
      if (aisleCols.has(c)) continue;
      seatNumber += 1;
      seats.push({
        id: `${rowLabel}-${seatNumber}`,
        rowLabel,
        seatNumber,
        gridRow: r,
        gridCol: c,
        type: rowLabel === "A" && seatNumber <= 6 ? "wheelchair" : "standard",
      });
    }
  }
  return seats;
}
