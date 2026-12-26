import React from "react";
import { useLocalSearchParams } from "expo-router";

import { FilmDetailScreen } from "../../screens/browse/FilmDetailScreen";

export default function MovieDetailRoute() {
  const params = useLocalSearchParams<{
    tmdbId?: string;
    date?: string;
    showtimeId?: string;
  }>();
  const tmdbId = Number(params.tmdbId ?? "0");
  return (
    <FilmDetailScreen
      tmdbId={tmdbId}
      initialDate={typeof params.date === "string" ? params.date : undefined}
      initialShowtimeId={typeof params.showtimeId === "string" ? params.showtimeId : undefined}
    />
  );
}
