export type SeatType = "standard" | "wheelchair";

export interface WheelchairPlacement {
  rowLabel: string;
  seatNumber: number;
}

export interface SeatLayoutSpec {
  rows: number;
  seatsPerRow: number;
  aislesAfter: number[];
  wheelchairs: WheelchairPlacement[];
}

export interface GeneratedSeat {
  rowLabel: string;
  seatNumber: number;
  gridRow: number;
  gridCol: number;
  type: SeatType;
}

export interface GeneratedLayout {
  rows: number;
  cols: number;
  seats: GeneratedSeat[];
}

// Large auditorium: 16 rows x 22 seats split into blocks of 4 | 14 | 4 by two
// aisles. Row A carries 6 wheelchair spaces, three beside each aisle.
export const LARGE_SCREEN_LAYOUT: SeatLayoutSpec = {
  rows: 16,
  seatsPerRow: 22,
  aislesAfter: [4, 18],
  wheelchairs: [
    { rowLabel: "A", seatNumber: 3 },
    { rowLabel: "A", seatNumber: 4 },
    { rowLabel: "A", seatNumber: 5 },
    { rowLabel: "A", seatNumber: 17 },
    { rowLabel: "A", seatNumber: 18 },
    { rowLabel: "A", seatNumber: 19 },
  ],
};

// Small auditorium: 10 rows x 14 seats split into blocks of 7 | 7 by a centre
// aisle. Row A carries 2 wheelchair spaces beside that aisle.
export const SMALL_SCREEN_LAYOUT: SeatLayoutSpec = {
  rows: 10,
  seatsPerRow: 14,
  aislesAfter: [7],
  wheelchairs: [
    { rowLabel: "A", seatNumber: 7 },
    { rowLabel: "A", seatNumber: 8 },
  ],
};

export function rowLabelFor(index: number): string {
  let label = "";
  let current = index;
  while (current >= 0) {
    label = String.fromCharCode(65 + (current % 26)) + label;
    current = Math.floor(current / 26) - 1;
  }
  return label;
}

function buildColumnMap(
  seatsPerRow: number,
  aislesAfter: number[],
): { seatToCol: number[]; cols: number } {
  const boundaries = [...new Set(aislesAfter)].sort((a, b) => a - b);
  const seatToCol: number[] = [];
  let col = 0;
  let boundaryIndex = 0;

  for (let seatNumber = 1; seatNumber <= seatsPerRow; seatNumber += 1) {
    seatToCol.push(col);
    col += 1;
    while (boundaryIndex < boundaries.length && boundaries[boundaryIndex] === seatNumber) {
      col += 1;
      boundaryIndex += 1;
    }
  }

  return { seatToCol, cols: col };
}

export function generateSeatLayout(spec: SeatLayoutSpec): GeneratedLayout {
  const wheelchairKeys = new Set(
    spec.wheelchairs.map((placement) => `${placement.rowLabel}:${placement.seatNumber}`),
  );
  const { seatToCol, cols } = buildColumnMap(spec.seatsPerRow, spec.aislesAfter);
  const seats: GeneratedSeat[] = [];

  for (let rowIndex = 0; rowIndex < spec.rows; rowIndex += 1) {
    const rowLabel = rowLabelFor(rowIndex);
    for (let seatNumber = 1; seatNumber <= spec.seatsPerRow; seatNumber += 1) {
      const gridCol = seatToCol[seatNumber - 1];
      if (gridCol === undefined) {
        throw new Error(`missing grid column for seat ${seatNumber}`);
      }
      seats.push({
        rowLabel,
        seatNumber,
        gridRow: rowIndex,
        gridCol,
        type: wheelchairKeys.has(`${rowLabel}:${seatNumber}`) ? "wheelchair" : "standard",
      });
    }
  }

  return { rows: spec.rows, cols, seats };
}
