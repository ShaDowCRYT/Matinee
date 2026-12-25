import type { StyleProp, ViewStyle } from "react-native";

export type PosterArtKind = "sun" | "moon" | "ember";

export type PosterArtProps = {
  kind: PosterArtKind;
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
};
