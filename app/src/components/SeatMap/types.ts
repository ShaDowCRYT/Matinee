export type SeatType = "standard" | "wheelchair";
export type SeatState = "available" | "held" | "heldByMe" | "sold";

export type SeatItem = {
  id: string;
  rowLabel: string;
  seatNumber: number;
  gridRow: number;
  gridCol: number;
  type: SeatType;
};

export type SeatStates = Record<string, SeatState | undefined>;

export type SeatMapProps = {
  seats: SeatItem[];
  seatStates: SeatStates;
  selectedIds: string[];
  onToggleSeat: (seatId: string) => void;
  maxSelectable: number;
};

export type SeatCell = SeatItem | null;
export type SeatGrid = {
  rows: string[];
  cols: number;
  cellsByRow: Record<string, SeatCell[]>;
  aisleAfterCols: number[];
};
