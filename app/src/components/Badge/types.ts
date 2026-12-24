export type BadgeType = "paid" | "refunded" | "cancelled" | "soldOut" | "stale" | "rating";

export type BadgeProps = {
  type: BadgeType;
  label: string;
  accessibilityLabel?: string;
};

