import { apiFetch } from "../../api/client";
import { readApiFailure } from "../../api/errors";
import type { FetchLike, Movie, MoviePage, MoviesResponse } from "../../api/types";

export async function fetchNowPlaying(
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<MoviesResponse<MoviePage>> {
  const response = await fetcher("/movies/now-playing", {
    method: "GET",
    auth: "none",
    signal,
  } as RequestInit);
  if (!response.ok) {
    throw await readApiFailure(response, "/movies/now-playing", "GET");
  }
  return (await response.json()) as MoviesResponse<MoviePage>;
}

export async function fetchUpcoming(
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<MoviesResponse<MoviePage>> {
  const response = await fetcher("/movies/upcoming", {
    method: "GET",
    auth: "none",
    signal,
  } as RequestInit);
  if (!response.ok) {
    throw await readApiFailure(response, "/movies/upcoming", "GET");
  }
  return (await response.json()) as MoviesResponse<MoviePage>;
}

export async function fetchSearchMovies(
  query: string,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<MoviesResponse<MoviePage>> {
  const trimmed = query.trim();
  const path = `/movies/search?q=${encodeURIComponent(trimmed)}`;
  const response = await fetcher(path, {
    method: "GET",
    auth: "none",
    signal,
  } as RequestInit);
  if (!response.ok) {
    throw await readApiFailure(response, "/movies/search", "GET");
  }
  return (await response.json()) as MoviesResponse<MoviePage>;
}

export async function fetchMovie(
  tmdbId: number,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<MoviesResponse<Movie>> {
  const path = `/movies/${tmdbId}`;
  const response = await fetcher(path, {
    method: "GET",
    auth: "none",
    signal,
  } as RequestInit);
  if (!response.ok) {
    throw await readApiFailure(response, path, "GET");
  }
  return (await response.json()) as MoviesResponse<Movie>;
}
