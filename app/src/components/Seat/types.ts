export type SeatVisualState = "available" | "selected" | "held" | "sold" | "wheelchair";

export type SeatProps = {
  id: string;
  rowLabel: string;
  seatNumber: number;
  type: "standard" | "wheelchair";
  state: SeatVisualState;
  selected?: boolean;
  onPress: (id: string) => void;
  disabled?: boolean;
};
