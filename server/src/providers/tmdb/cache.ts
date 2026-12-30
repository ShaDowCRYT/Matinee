import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { readCacheJson, writeCacheJson, type CacheStore } from "../../lib/cache.js";
import type { TmdbClient } from "./client.js";
import {
  mapGenreList,
  mapMovieDetail,
  mapMoviePage,
  TmdbNotFoundError,
  TmdbShapeError,
  TmdbUnavailableError,
} from "./mapper.js";
import type { Genre, Movie, MoviePage, TmdbServiceResult } from "./types.js";

const FRESH_TTL = {
  movie: 24 * 60 * 60,
  genres: 7 * 24 * 60 * 60,
  nowPlaying: 6 * 60 * 60,
  upcoming: 6 * 60 * 60,
  search: 60 * 60,
} as const;
const EMPTY_FRESH_TTL_SECONDS = 60;
const STALE_TTL_SECONDS = 7 * 24 * 60 * 60;
const FRESH_PREFIX = "tmdb:v1:fresh:";
const STALE_PREFIX = "tmdb:v1:stale:";
const LAGOS_TZ = "Africa/Lagos";

const lagosDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: LAGOS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function lagosDateOffset(now: Date, daysAhead: number): string {
  const shifted = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = lagosDateFormatter.formatToParts(shifted);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export interface TmdbServiceOptions {
  client: TmdbClient;
  cacheStore?: CacheStore;
  imageBaseUrl: string;
  region: string;
  language: string;
  now?: () => Date;
}

function freshKey(name: string): string {
  return `${FRESH_PREFIX}${name}`;
}
function staleKey(name: string): string {
  return `${STALE_PREFIX}${name}`;
}

export function createTmdbService(options: TmdbServiceOptions) {
  const { client, cacheStore, imageBaseUrl, region, language } = options;
  const now = options.now ?? (() => new Date());
  const inflight = new Map<string, Promise<unknown>>();

  async function readFresh<T>(name: string): Promise<T | undefined> {
    if (!cacheStore) return undefined;
    return readCacheJson<T>(cacheStore, freshKey(name));
  }
  async function readStale<T>(name: string): Promise<T | undefined> {
    if (!cacheStore) return undefined;
    return readCacheJson<T>(cacheStore, staleKey(name));
  }
  async function writeCopies<T>(name: string, value: T, ttlSeconds: number): Promise<void> {
    if (!cacheStore) return;
    await writeCacheJson(cacheStore, freshKey(name), value, ttlSeconds);
    await writeCacheJson(cacheStore, staleKey(name), value, STALE_TTL_SECONDS);
  }
  async function writeFreshOnly<T>(name: string, value: T, ttlSeconds: number): Promise<void> {
    if (!cacheStore) return;
    await writeCacheJson(cacheStore, freshKey(name), value, ttlSeconds);
  }

  async function cached<T>(
    name: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
    isEmpty?: (value: T) => boolean,
  ): Promise<TmdbServiceResult<T>> {
    const fresh = await readFresh<T>(name);
    if (fresh !== undefined) return { data: fresh, stale: false };

    const existing = inflight.get(name) as Promise<TmdbServiceResult<T>> | undefined;
    if (existing) return existing;

    const promise = (async (): Promise<TmdbServiceResult<T>> => {
      try {
        const data = await loader();
        if (isEmpty?.(data)) {
          await writeFreshOnly(name, data, EMPTY_FRESH_TTL_SECONDS);
        } else {
          await writeCopies(name, data, ttlSeconds);
        }
        return { data, stale: false };
      } catch (error) {
        if (error instanceof TmdbNotFoundError) throw error;
        if (error instanceof TmdbUnavailableError || error instanceof TmdbShapeError) {
          const stale = await readStale<T>(name);
          if (stale !== undefined) {
            logger.warn("tmdb serving stale cache after failure", { key: name, error: getErrorMessage(error) });
            return { data: stale, stale: true };
          }
          throw new TmdbUnavailableError("TMDB unavailable and no cached data");
        }
        throw error;
      } finally {
        inflight.delete(name);
      }
    })();

    inflight.set(name, promise as Promise<unknown>);
    return promise;
  }

  async function genres(): Promise<Genre[]> {
    const result = await cached("genres", FRESH_TTL.genres, async () => {
      const raw = await client.getJson("/genre/movie/list", { language });
      return mapGenreList(raw);
    });
    return result.data;
  }

  async function genreMap(): Promise<Map<number, string>> {
    const list = await genres();
    return new Map(list.map((g) => [g.id, g.name]));
  }

  async function nowPlaying(page: number): Promise<TmdbServiceResult<MoviePage>> {
    return cached(`now-playing:${region}:${language}:${page}`, FRESH_TTL.nowPlaying, async () => {
      const [raw, map] = await Promise.all([
        client.getJson("/movie/now_playing", { region, language, page }),
        genreMap(),
      ]);
      return mapMoviePage(raw, { imageBaseUrl }, map);
    });
  }

  async function upcoming(page: number): Promise<TmdbServiceResult<MoviePage>> {
    const today = now();
    const gte = lagosDateOffset(today, 1);
    const lte = lagosDateOffset(today, 90);
    return cached(
      `upcoming:${region}:${language}:${page}`,
      FRESH_TTL.upcoming,
      async () => {
        const [raw, map, currentPlaying] = await Promise.all([
          client.getJson("/discover/movie", {
            "primary_release_date.gte": gte,
            "primary_release_date.lte": lte,
            sort_by: "popularity.desc",
            with_release_type: "2|3",
            include_adult: "false",
            language,
            page,
          }),
          genreMap(),
          nowPlaying(1).catch(() => ({ data: { page: 1, totalPages: 1, results: [] }, stale: false })),
        ]);
        const mapped = mapMoviePage(raw, { imageBaseUrl }, map);
        const nowPlayingIds = new Set(currentPlaying.data.results.map((item) => item.id));
        return {
          ...mapped,
          results: mapped.results.filter((item) => !nowPlayingIds.has(item.id)),
        };
      },
      (data) => data.results.length === 0,
    );
  }

  async function search(query: string, page: number): Promise<TmdbServiceResult<MoviePage>> {
    const normalized = query.trim().toLowerCase();
    return cached(`search:${language}:${page}:${normalized}`, FRESH_TTL.search, async () => {
      const [raw, map] = await Promise.all([
        client.getJson("/search/movie", { query, language, page, include_adult: "false" }),
        genreMap(),
      ]);
      return mapMoviePage(raw, { imageBaseUrl }, map);
    });
  }

  async function movie(id: number): Promise<TmdbServiceResult<Movie>> {
    return cached(`movie:${language}:${id}`, FRESH_TTL.movie, async () => {
      const [raw, map] = await Promise.all([
        client.getJson(`/movie/${id}`, { language, append_to_response: "credits" }),
        genreMap(),
      ]);
      return mapMovieDetail(raw, { imageBaseUrl }, map);
    });
  }

  return { nowPlaying, upcoming, search, movie, genres };
}

export type TmdbService = ReturnType<typeof createTmdbService>;
