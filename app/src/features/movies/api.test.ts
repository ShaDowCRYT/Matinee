import { describe, expect, it } from "vitest";

import { ApiError, mapApiError } from "../../api/errors";
import type { FetchLike, FetchResponse } from "../../api/types";
import { fetchMovieShowtimes } from "../showtimes/api";
import { fetchMovie, fetchNowPlaying, fetchSearchMovies, fetchUpcoming } from "./api";

function jsonResponse(body: unknown, status = 200): FetchResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe("browse api query functions", () => {
  it("fetches now playing, upcoming, search, and detail with auth none", async () => {
    const calls: Array<{ path: string; init?: RequestInit }> = [];
    const fakeFetch: FetchLike = async (path, init) => {
      calls.push({ path, init });
      return jsonResponse({
        data: { page: 1, totalPages: 1, results: [] },
        stale: false,
      });
    };

    await fetchNowPlaying(fakeFetch);
    await fetchUpcoming(fakeFetch);
    await fetchSearchMovies("  night train  ", fakeFetch);
    await fetchMovie(42, fakeFetch);

    expect(calls.map((c) => c.path)).toEqual([
      "/movies/now-playing",
      "/movies/upcoming",
      "/movies/search?q=night%20train",
      "/movies/42",
    ]);
    for (const call of calls) {
      expect((call.init as { auth?: string } | undefined)?.auth).toBe("none");
    }
  });

  it("fetches movie showtimes with days parameter", async () => {
    const paths: string[] = [];
    const fakeFetch: FetchLike = async (path) => {
      paths.push(path);
      return jsonResponse({
        movie: { tmdbId: 42, title: "Test Film", posterUrl: null },
        from: "2026-12-18",
        days: 7,
        dates: [],
      });
    };

    const result = await fetchMovieShowtimes(42, 7, fakeFetch);
    expect(paths).toEqual(["/movies/42/showtimes?days=7"]);
    expect(result.movie.tmdbId).toBe(42);
  });

  it("maps TMDB_UNAVAILABLE and MOVIE_NOT_FOUND errors", async () => {
    const unavailableFetch: FetchLike = async () =>
      jsonResponse({ error: "TMDB unavailable", code: "TMDB_UNAVAILABLE" }, 503);
    await expect(fetchNowPlaying(unavailableFetch)).rejects.toMatchObject({
      code: "TMDB_UNAVAILABLE",
      status: 503,
    });
    expect(mapApiError(new ApiError(503, "TMDB_UNAVAILABLE"))).toMatchObject({
      code: "TMDB_UNAVAILABLE",
      kind: "busy",
    });

    const notFoundFetch: FetchLike = async () =>
      jsonResponse({ error: "Movie not found", code: "MOVIE_NOT_FOUND" }, 404);
    await expect(fetchMovie(999, notFoundFetch)).rejects.toMatchObject({
      code: "MOVIE_NOT_FOUND",
      status: 404,
    });
    expect(mapApiError(new ApiError(404, "MOVIE_NOT_FOUND"))).toMatchObject({
      code: "MOVIE_NOT_FOUND",
      kind: "fatal",
    });
  });
});
