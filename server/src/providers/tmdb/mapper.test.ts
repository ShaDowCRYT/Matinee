import { describe, expect, it, vi } from "vitest";

import { createTmdbClient } from "./client.js";
import { createTmdbService } from "./cache.js";
import {
  TmdbNotFoundError,
  TmdbUnavailableError,
  buildImageUrl,
  mapMovieDetail,
  mapMoviePage,
} from "./mapper.js";
import type { CacheStore } from "../../lib/cache.js";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function makeStore() {
  const data = new Map<string, { value: string; ttl: number }>();
  const store: CacheStore = {
    get: vi.fn(async (key: string) => data.get(key)?.value ?? null),
    set: vi.fn(async (key: string, value: string, _mode: "EX", seconds: number) => {
      data.set(key, { value, ttl: seconds });
      return "OK";
    }),
    del: vi.fn(async (...keys: string[]) => {
      let count = 0;
      for (const key of keys) if (data.delete(key)) count += 1;
      return count;
    }),
  };
  return { store, data };
}

const genresPayload = { genres: [{ id: 28, name: "Action" }, { id: 35, name: "Comedy" }] };

const nowPlayingPayload = {
  page: 1,
  total_pages: 3,
  results: [
    {
      id: 10,
      title: "Test Film",
      overview: "A test",
      release_date: "2026-12-01",
      vote_average: 7.5,
      poster_path: "/p.jpg",
      backdrop_path: "/b.jpg",
      genre_ids: [28],
    },
  ],
};

const moviePayload = {
  id: 10,
  title: "Test Film",
  overview: "A test",
  release_date: "2026-12-01",
  vote_average: 7.5,
  poster_path: "/p.jpg",
  backdrop_path: "/b.jpg",
  genres: [{ id: 28, name: "Action" }],
  runtime: 123,
  tagline: "Tag",
  credits: { cast: [{ name: "Ada", character: "Hero", profile_path: "/c.jpg" }] },
};

function makeFetch(handler: (url: string) => Response | Promise<Response>) {
  return vi.fn(async (input: string | URL) => handler(String(input)));
}

function serviceWith(
  fetchFn: ReturnType<typeof makeFetch>,
  store?: CacheStore,
) {
  const client = createTmdbClient({
    baseUrl: "https://api.themoviedb.org/3",
    token: "secret-token",
    fetchFn,
    sleep: async () => {},
    random: () => 0,
  });
  return createTmdbService({
    client,
    cacheStore: store,
    imageBaseUrl: "https://image.tmdb.org/t/p",
    region: "NG",
    language: "en-US",
  });
}

describe("tmdb mapper", () => {
  it("builds image URLs and returns null for missing paths", () => {
    expect(buildImageUrl("https://image.tmdb.org/t/p", "/p.jpg", "w342")).toBe(
      "https://image.tmdb.org/t/p/w342/p.jpg",
    );
    expect(buildImageUrl("https://image.tmdb.org/t/p/", "p.jpg", "w500")).toBe(
      "https://image.tmdb.org/t/p/w500/p.jpg",
    );
    expect(buildImageUrl("https://image.tmdb.org/t/p", null, "w342")).toBeNull();
  });

  it("maps movie detail to Matinee shape", () => {
    const movie = mapMovieDetail(moviePayload, { imageBaseUrl: "https://image.tmdb.org/t/p" }, new Map());
    expect(movie).toMatchObject({
      id: 10,
      title: "Test Film",
      releaseDate: "2026-12-01",
      rating: 7.5,
      runtimeMinutes: 123,
      tagline: "Tag",
    });
    expect(movie.posterUrl).toBe("https://image.tmdb.org/t/p/w500/p.jpg");
    expect(movie.backdropUrl).toBe("https://image.tmdb.org/t/p/w1280/b.jpg");
    expect(movie.cast[0]).toEqual({
      name: "Ada",
      character: "Hero",
      profileUrl: "https://image.tmdb.org/t/p/w185/c.jpg",
    });
  });

  it("rejects a renamed TMDB field (API-2 isolation)", () => {
    const bad = { ...nowPlayingPayload, results: [{ ...nowPlayingPayload.results[0] }] };
    // rename poster_path -> posterPath to simulate TMDB shape change
    const renamed = bad.results[0] as Record<string, unknown>;
    renamed.posterPath = renamed.poster_path;
    delete renamed.poster_path;
    expect(() => mapMoviePage(bad, { imageBaseUrl: "https://image.tmdb.org/t/p" }, new Map())).toThrow();
  });
});

describe("tmdb service cache/retry/fallback", () => {
  it("serves cache hit without calling TMDB again", async () => {
    const { store } = makeStore();
    const fetchFn = makeFetch((url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse(genresPayload);
      if (url.includes("/movie/now_playing")) return jsonResponse(nowPlayingPayload);
      return jsonResponse({}, 404);
    });
    const service = serviceWith(fetchFn, store);

    const first = await service.nowPlaying(1);
    const second = await service.nowPlaying(1);

    expect(first.stale).toBe(false);
    expect(second.stale).toBe(false);
    expect(second.data.results[0]?.title).toBe("Test Film");
    const nowPlayingCalls = fetchFn.mock.calls.filter(([u]) => String(u).includes("/movie/now_playing"));
    expect(nowPlayingCalls).toHaveLength(1);
  });

  it("retries 5xx twice then succeeds", async () => {
    const { store } = makeStore();
    let nowPlayingAttempts = 0;
    const fetchFn = makeFetch((url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse(genresPayload);
      if (url.includes("/movie/now_playing")) {
        nowPlayingAttempts += 1;
        if (nowPlayingAttempts < 3) return jsonResponse({}, 503);
        return jsonResponse(nowPlayingPayload);
      }
      return jsonResponse({}, 404);
    });
    const service = serviceWith(fetchFn, store);
    const result = await service.nowPlaying(1);
    expect(result.data.results).toHaveLength(1);
    expect(nowPlayingAttempts).toBe(3);
  });

  it("returns 404 only once for unknown movie", async () => {
    const { store } = makeStore();
    let calls = 0;
    const fetchFn = makeFetch((url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse(genresPayload);
      if (url.includes("/movie/999")) {
        calls += 1;
        return jsonResponse({ status_code: 34 }, 404);
      }
      return jsonResponse({}, 404);
    });
    const service = serviceWith(fetchFn, store);
    await expect(service.movie(999)).rejects.toBeInstanceOf(TmdbNotFoundError);
    expect(calls).toBe(1);
  });

  it("serves stale data when TMDB is down and stale exists", async () => {
    const { store, data } = makeStore();
    let failNowPlaying = false;
    const fetchFn = makeFetch((url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse(genresPayload);
      if (url.includes("/movie/now_playing")) {
        if (failNowPlaying) return jsonResponse({}, 503);
        return jsonResponse(nowPlayingPayload);
      }
      return jsonResponse({}, 404);
    });
    const service = serviceWith(fetchFn, store);

    await service.nowPlaying(1);
    failNowPlaying = true;
    // delete fresh key to simulate expiry
    const keys = [...data.keys()];
    for (const key of keys) {
      if (key.startsWith("tmdb:v1:fresh:now-playing")) {
        await store.del(key);
      }
    }

    const result = await service.nowPlaying(1);
    expect(result.stale).toBe(true);
    expect(result.data.results[0]?.id).toBe(10);
  });

  it("returns TMDB unavailable when down and nothing cached", async () => {
    const { store } = makeStore();
    const fetchFn = makeFetch((url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse({}, 503);
      return jsonResponse({}, 503);
    });
    const service = serviceWith(fetchFn, store);
    await expect(service.nowPlaying(1)).rejects.toBeInstanceOf(TmdbUnavailableError);
  });

  it("fails open when Redis is down (reads/writes throw)", async () => {
    const brokenStore: CacheStore = {
      get: async () => { throw new Error("redis down"); },
      set: async () => { throw new Error("redis down"); },
      del: async () => { throw new Error("redis down"); },
    };
    const fetchFn = makeFetch((url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse(genresPayload);
      if (url.includes("/movie/now_playing")) return jsonResponse(nowPlayingPayload);
      return jsonResponse({}, 404);
    });
    const service = serviceWith(fetchFn, brokenStore);

    const result = await service.nowPlaying(1);
    expect(result.stale).toBe(false);
    expect(result.data.results[0]?.title).toBe("Test Film");
  });

  it("single-flight: 10 concurrent identical misses make 1 upstream call", async () => {
    const { store } = makeStore();
    let nowPlayingCalls = 0;
    const fetchFn = makeFetch(async (url) => {
      if (url.includes("/genre/movie/list")) return jsonResponse(genresPayload);
      if (url.includes("/movie/now_playing")) {
        nowPlayingCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return jsonResponse(nowPlayingPayload);
      }
      return jsonResponse({}, 404);
    });
    const service = serviceWith(fetchFn, store);

    const results = await Promise.all(Array.from({ length: 10 }, () => service.nowPlaying(1)));
    expect(results).toHaveLength(10);
    expect(nowPlayingCalls).toBe(1);
    expect(results.every((r) => r.data.results[0]?.id === 10)).toBe(true);
  });
});
