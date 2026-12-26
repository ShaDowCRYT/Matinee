import { apiFetch } from "../../api/client";
import { readApiFailure } from "../../api/errors";
import type { FetchLike, MovieShowtimesResult } from "../../api/types";

export async function fetchMovieShowtimes(
  tmdbId: number,
  days = 7,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<MovieShowtimesResult> {
  const path = `/movies/${tmdbId}/showtimes?days=${days}`;
  const response = await fetcher(path, {
    method: "GET",
    auth: "none",
    signal,
  } as RequestInit);
  if (!response.ok) {
    throw await readApiFailure(response, path, "GET");
  }
  return (await response.json()) as MovieShowtimesResult;
}
