import React from "react";
import { Pressable, View } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import { Badge } from "../Badge";
import { Icon } from "../Icon";
import { Skeleton } from "../Skeleton";
import type { MovieCardProps } from "./types";

export function MovieCard({ title, posterUrl, ratingLabel, ratingValue, layout = "rail", loading = false, onPress, accessibilityLabel }: MovieCardProps) {
  const { color } = useTheme();
  const a11y = accessibilityLabel ?? (typeof ratingValue === "number" ? `${title}, rated ${ratingValue} out of 10` : title);

  if (loading) {
    if (layout === "list") {
      return (
        <View style={{ flexDirection: "row", gap: tokens.space.md, alignItems: "center" }}>
          <Skeleton shape="poster" width={72} height={108} />
          <View style={{ flex: 1, gap: tokens.space.xs }}>
            <Skeleton shape="line" width="80%" />
            <Skeleton shape="line" width="40%" />
          </View>
        </View>
      );
    }
    return <Skeleton shape="movieCard" width={140} height={260} />;
  }

  const poster = (
    <PosterImage posterUrl={posterUrl} width={layout === "rail" ? 140 : 72} height={layout === "rail" ? 210 : 108} />
  );

  if (layout === "list") {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", gap: tokens.space.md, alignItems: "center", minHeight: 44, opacity: pressed ? 0.9 : 1 })}>
        <View style={{ width: 72, height: 108, borderRadius: tokens.radius.md, overflow: "hidden", backgroundColor: color.surfaceRaised }}>
          {poster}
        </View>
        <View style={{ flex: 1, gap: tokens.space.xs }}>
          <Text variant="headline" numberOfLines={2}>{title}</Text>
          {ratingLabel ? <Badge type="rating" label={ratingLabel} accessibilityLabel={`Rating ${ratingLabel}`} /> : null}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={({ pressed }) => ({ width: 140, opacity: pressed ? 0.9 : 1 })}>
      <View style={{ width: 140, height: 210, borderRadius: tokens.radius.md, overflow: "hidden", backgroundColor: color.surfaceRaised }}>
        {poster}
        {ratingLabel ? <View style={{ position: "absolute", top: tokens.space.xs, left: tokens.space.xs }}><Badge type="rating" label={ratingLabel} accessibilityLabel={`Rating ${ratingLabel}`} /></View> : null}
      </View>
      <Text variant="callout" numberOfLines={2} style={{ marginTop: tokens.space.xs }}>{title}</Text>
    </Pressable>
  );
}

function PosterImage({ posterUrl, width, height }: { posterUrl?: string | null; width: number; height: number }) {
  const { color } = useTheme();
  if (!posterUrl) {
    return (
      <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceRaised }}>
        <Icon name="film" color="textSecondary" accessibilityLabel="No poster" />
      </View>
    );
  }
  return <Image source={{ uri: posterUrl }} style={{ width, height }} contentFit="cover" transition={200} cachePolicy="disk" accessibilityLabel="Movie poster" />;
}

export type { MovieCardProps } from "./types";
