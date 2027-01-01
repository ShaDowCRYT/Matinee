import React from "react";
import { Image } from "expo-image";

import tmdbLogo from "../../../assets/images/tmdb-logo.png";
import type { TmdbLogoProps } from "./types";

const TMDB_LOGO_RATIO = 219 / 512;

export function TmdbLogo({ width = 140, accessibilityLabel = "TMDB logo" }: TmdbLogoProps) {
  const height = Math.round(width * TMDB_LOGO_RATIO);
  return (
    <Image
      source={tmdbLogo}
      style={{ width, height }}
      contentFit="contain"
      cachePolicy="disk"
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    />
  );
}

export type { TmdbLogoProps } from "./types";
