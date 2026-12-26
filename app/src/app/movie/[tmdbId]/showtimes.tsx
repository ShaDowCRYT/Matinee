import React from "react";
import { useLocalSearchParams } from "expo-router";

import { ShowtimesScreen } from "../../../screens/browse/ShowtimesScreen";

export default function MovieShowtimesRoute() {
  const params = useLocalSearchParams<{
    tmdbId?: string;
    date?: string;
    showtimeId?: string;
  }>();
  const tmdbId = Number(params.tmdbId ?? "0");
  return (
    <ShowtimesScreen
      tmdbId={tmdbId}
      initialDate={typeof params.date === "string" ? params.date : undefined}
      initialShowtimeId={typeof params.showtimeId === "string" ? params.showtimeId : undefined}
    />
  );
}
