import { describe, expect, it, vi } from "vitest";

import type { CacheStore } from "../../lib/cache.js";
import {
  createCatalogueService,
  MovieNotFoundError,
  ShowtimeNotFoundError,
} from "./service.js";
import type { CatalogueRepository, ScreenLayout, ShowtimeRow } from "./types.js";

const SHOWTIME_ID = "11111111-1111-4111-8111-111111111111";
const SCREEN_ID = "22222222-2222-4222-8222-222222222222";
const CINEMA_ID = "33333333-3333-4333-8333-333333333333";
const MOVIE_ID = "44444444-4444-4444-8444-444444444444";

function showtimeRow(overrides: Partial<ShowtimeRow> = {}): ShowtimeRow {
  return {
    id: SHOWTIME_ID,
    startsAt: new Date("2026-12-11T10:00:00.000Z"),
    priceCents: 600,
    currency: "USD",
    status: "scheduled",
    screenId: SCREEN_ID,
    screenName: "Screen 1",
    cinemaId: CINEMA_ID,
    cinemaName: "Marigold Screenhouse",
    cinemaArea: "Lekki",
    movieId: MOVIE_ID,
    movieTmdbId: 100,
    movieTitle: "Test Film",
    moviePosterUrl: "https://image.example/poster.jpg",
    ...overrides,
  };
}

function layout(): ScreenLayout {
  return {
    rows: 2,
    cols: 2,
    seats: [
      { id: "s1", rowLabel: "A", seatNumber: 1, gridRow: 0, gridCol: 0, type: "standard" },
      { id: "s2", rowLabel: "A", seatNumber: 2, gridRow: 0, gridCol: 1, type: "wheelchair" },
    ],
  };
}

function makeRepository(overrides: Partial<CatalogueRepository> = {}): CatalogueRepository {
  return {
    listCinemas: vi.fn(async () => []),
    findCinema: vi.fn(async () => ({
      id: CINEMA_ID,
      name: "Marigold Screenhouse",
      area: "Lekki",

    })),
    findMovieByTmdbId: vi.fn(async () => ({
      id: MOVIE_ID,
      tmdbId: 100,
      title: "Test Film",
      posterUrl: null,
    })),
    listShowtimesByMovie: vi.fn(async () => []),
    listShowtimesByCinema: vi.fn(async () => []),
    findShowtime: vi.fn(async () => showtimeRow()),
    getScreenLayout: vi.fn(async () => layout()),
    ...overrides,
  };
}

function memoryStore(): CacheStore & { size: () => number } {
  const data = new Map<string, string>();
  return {
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => {
      data.set(key, value);
      return "OK";
    },
    del: async (...keys) => {
      for (const key of keys) data.delete(key);
      return keys.length;
    },
    size: () => data.size,
  };
}

describe("catalogue service caching", () => {
  it("loads the screen layout once and serves the second call from cache", async () => {
    const repository = makeRepository();
    const service = createCatalogueService({ repository, cacheStore: memoryStore() });

    await service.seatMap(SHOWTIME_ID);
    await service.seatMap(SHOWTIME_ID);

    expect(repository.getScreenLayout).toHaveBeenCalledTimes(1);
    expect(repository.findShowtime).toHaveBeenCalledTimes(2);
  });

  it("caches showtime lists for five minutes worth of reuse", async () => {
    const repository = makeRepository({ listShowtimesByMovie: vi.fn(async () => []) });
    const store = memoryStore();
    const service = createCatalogueService({ repository, cacheStore: store });

    await service.movieShowtimes(100, "2026-12-11", 7);
    await service.movieShowtimes(100, "2026-12-11", 7);

    expect(repository.listShowtimesByMovie).toHaveBeenCalledTimes(1);
    expect(store.size()).toBe(1);
  });

  it("still returns the seat map when Redis is down (fail open)", async () => {
    const repository = makeRepository();
    const down: CacheStore = {
      get: async () => {
        throw new Error("redis down");
      },
      set: async () => {
        throw new Error("redis down");
      },
      del: async () => {
        throw new Error("redis down");
      },
    };
    const service = createCatalogueService({ repository, cacheStore: down });

    const result = await service.seatMap(SHOWTIME_ID);

    expect(result.layout.seats).toHaveLength(2);
    expect(repository.getScreenLayout).toHaveBeenCalledTimes(1);
  });
});

describe("catalogue service grouping", () => {
  it("groups film showtimes by Lagos date and then by cinema", async () => {
    const repository = makeRepository({
      listShowtimesByMovie: vi.fn(async () => [
        showtimeRow({ id: "a", startsAt: new Date("2026-12-11T22:30:00.000Z") }),
        showtimeRow({ id: "b", startsAt: new Date("2026-12-11T23:30:00.000Z") }),
        showtimeRow({
          id: "c",
          startsAt: new Date("2026-12-11T10:00:00.000Z"),
          cinemaId: "cinema-2",
          cinemaName: "Cobalt Cinema Hall",
        }),
      ]),
    });
    const service = createCatalogueService({ repository });

    const result = await service.movieShowtimes(100, "2026-12-11", 7);

    expect(result.dates.map((date) => date.date)).toEqual(["2026-12-11", "2026-12-12"]);
    expect(result.dates[0]?.cinemas.map((cinema) => cinema.cinema.name)).toEqual([
      "Cobalt Cinema Hall",
      "Marigold Screenhouse",
    ]);
    expect(result.dates[1]?.cinemas[0]?.showtimes[0]?.id).toBe("b");
  });
});

describe("catalogue service errors", () => {
  it("throws MovieNotFoundError for an unknown film", async () => {
    const service = createCatalogueService({
      repository: makeRepository({ findMovieByTmdbId: vi.fn(async () => undefined) }),
    });

    await expect(service.movieShowtimes(999)).rejects.toBeInstanceOf(MovieNotFoundError);
  });

  it("throws ShowtimeNotFoundError for an unknown showtime", async () => {
    const service = createCatalogueService({
      repository: makeRepository({ findShowtime: vi.fn(async () => undefined) }),
    });

    await expect(service.seatMap(SHOWTIME_ID)).rejects.toBeInstanceOf(ShowtimeNotFoundError);
  });
});
