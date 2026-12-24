export type MovieCardLayout = "rail" | "list";
export type MovieCardProps = {
  title: string;
  posterUrl?: string | null;
  ratingLabel?: string;
  ratingValue?: number;
  layout?: MovieCardLayout;
  loading?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};
