import { useQuery } from "@tanstack/react-query";

import { fetchMovieShowtimes } from "./api";

export const SHOWTIMES_STALE_MS = 60_000;

export const showtimeKeys = {
  byMovie: (tmdbId: number, days: number) => ["showtimes", "movie", tmdbId, days] as const,
};

export function useMovieShowtimes(tmdbId: number, days = 7) {
  return useQuery({
    queryKey: showtimeKeys.byMovie(tmdbId, days),
    queryFn: ({ signal }) => fetchMovieShowtimes(tmdbId, days, undefined, signal),
    enabled: Number.isFinite(tmdbId) && tmdbId > 0,
    staleTime: SHOWTIMES_STALE_MS,
  });
}
