import { describe, expect, it } from "vitest";

import type { CacheStore } from "../../lib/cache.js";
import { createTmdbService } from "./cache.js";
import type { TmdbClient } from "./client.js";

function createMemoryCache(): {
  store: CacheStore;
  ttls: Map<string, number>;
  values: Map<string, string>;
} {
  const values = new Map<string, string>();
  const ttls = new Map<string, number>();
  return {
    values,
    ttls,
    store: {
      get: async (key) => values.get(key) ?? null,
      set: async (key, value, _mode, ttlSeconds) => {
        values.set(key, value);
        ttls.set(key, ttlSeconds);
      },
      del: async (key) => {
        values.delete(key);
        ttls.delete(key);
      },
    },
  };
}

function makeRawMovie(id: number, title: string, releaseDate: string) {
  return {
    id,
    title,
    overview: "",
    release_date: releaseDate,
    vote_average: 7.2,
    poster_path: null,
    backdrop_path: null,
    genre_ids: [],
  };
}

describe("tmdb upcoming discover", () => {
  it("uses /discover/movie with computed Lagos dates, no region, excludes now-playing, and caches non-empty for 6h", async () => {
    const calls: Array<{ path: string; query: Record<string, string | number | undefined> }> = [];
    const client: TmdbClient = {
      getJson: async (path, query) => {
        calls.push({ path, query });
        if (path === "/genre/movie/list") {
          return { genres: [] };
        }
        if (path === "/movie/now_playing") {
          return { page: 1, total_pages: 1, results: [makeRawMovie(10, "Already Playing", "2026-12-10")] };
        }
        if (path === "/discover/movie") {
          return {
            page: 1,
            total_pages: 1,
            results: [
              makeRawMovie(10, "Already Playing", "2026-12-20"),
              makeRawMovie(20, "Future Film", "2027-01-15"),
            ],
          };
        }
        throw new Error(`Unexpected path: ${path}`);
      },
    };

    const cache = createMemoryCache();
    const service = createTmdbService({
      client,
      cacheStore: cache.store,
      imageBaseUrl: "https://image.tmdb.org/t/p",
      region: "NG",
      language: "en-US",
      now: () => new Date("2026-12-18T23:30:00.000Z"), // 2026-12-19 00:30 in Africa/Lagos
    });

    const result = await service.upcoming(1);
    expect(result.stale).toBe(false);
    expect(result.data.results.map((m) => m.id)).toEqual([20]);

    const discoverCall = calls.find((c) => c.path === "/discover/movie");
    expect(discoverCall?.query).toEqual({
      "primary_release_date.gte": "2026-12-20",
      "primary_release_date.lte": "2027-03-19",
      sort_by: "popularity.desc",
      with_release_type: "2|3",
      include_adult: "false",
      language: "en-US",
      page: 1,
    });
    expect(discoverCall?.query.region).toBeUndefined();
    expect(cache.ttls.get("tmdb:v1:fresh:upcoming:NG:en-US:1")).toBe(6 * 60 * 60);
    expect(cache.ttls.get("tmdb:v1:stale:upcoming:NG:en-US:1")).toBe(7 * 24 * 60 * 60);
  });

  it("caches an empty upcoming result for 60s only with no stale copy", async () => {
    const client: TmdbClient = {
      getJson: async (path) => {
        if (path === "/genre/movie/list") return { genres: [] };
        if (path === "/movie/now_playing") return { page: 1, total_pages: 1, results: [] };
        if (path === "/discover/movie") return { page: 1, total_pages: 1, results: [] };
        throw new Error(`Unexpected path: ${path}`);
      },
    };

    const cache = createMemoryCache();
    const service = createTmdbService({
      client,
      cacheStore: cache.store,
      imageBaseUrl: "https://image.tmdb.org/t/p",
      region: "NG",
      language: "en-US",
      now: () => new Date("2026-12-18T12:00:00.000Z"),
    });

    const result = await service.upcoming(1);
    expect(result.data.results).toEqual([]);
    expect(cache.ttls.get("tmdb:v1:fresh:upcoming:NG:en-US:1")).toBe(60);
    expect(cache.ttls.has("tmdb:v1:stale:upcoming:NG:en-US:1")).toBe(false);
  });
});
