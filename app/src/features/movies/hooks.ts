import { useQuery } from "@tanstack/react-query";

import { fetchMovie, fetchNowPlaying, fetchSearchMovies, fetchUpcoming } from "./api";

export const NOW_PLAYING_STALE_MS = 5 * 60_000;
export const UPCOMING_STALE_MS = 5 * 60_000;
export const MOVIE_STALE_MS = 10 * 60_000;

export const movieKeys = {
  all: ["movies"] as const,
  nowPlaying: ["movies", "now-playing"] as const,
  upcoming: ["movies", "upcoming"] as const,
  search: (q: string) => ["movies", "search", q.trim()] as const,
  detail: (tmdbId: number) => ["movies", "detail", tmdbId] as const,
};

let staleToastShownThisSession = false;

export function claimStaleToastSlot(): boolean {
  if (staleToastShownThisSession) return false;
  staleToastShownThisSession = true;
  return true;
}

export function resetStaleToastSlot(): void {
  staleToastShownThisSession = false;
}

export function useNowPlaying() {
  return useQuery({
    queryKey: movieKeys.nowPlaying,
    queryFn: ({ signal }) => fetchNowPlaying(undefined, signal),
    staleTime: NOW_PLAYING_STALE_MS,
  });
}

export function useUpcoming() {
  return useQuery({
    queryKey: movieKeys.upcoming,
    queryFn: ({ signal }) => fetchUpcoming(undefined, signal),
    staleTime: UPCOMING_STALE_MS,
  });
}

export function useSearch(q: string) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: movieKeys.search(trimmed),
    queryFn: ({ signal }) => fetchSearchMovies(trimmed, undefined, signal),
    enabled: trimmed.length > 0,
    staleTime: NOW_PLAYING_STALE_MS,
  });
}

export function useMovie(tmdbId: number) {
  return useQuery({
    queryKey: movieKeys.detail(tmdbId),
    queryFn: ({ signal }) => fetchMovie(tmdbId, undefined, signal),
    enabled: Number.isFinite(tmdbId) && tmdbId > 0,
    staleTime: MOVIE_STALE_MS,
  });
}
