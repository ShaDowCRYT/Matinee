import { readCacheJson, writeCacheJson, type CacheStore } from "../../lib/cache.js";
import {
  cinemaShowtimesCacheKey,
  LAYOUT_TTL_SECONDS,
  layoutCacheKey,
  movieShowtimesCacheKey,
  SHOWTIME_LIST_TTL_SECONDS,
} from "./cacheKeys.js";
import {
  groupByLagosDate,
  lagosDateRangeUtc,
  todayLagosDate,
} from "./dates.js";
import type {
  CatalogueRepository,
  ScreenLayout,
  ShowtimeRow,
  ShowtimeStatus,
} from "./types.js";

export class MovieNotFoundError extends Error {
  constructor() {
    super("Movie not found");
    this.name = "MovieNotFoundError";
  }
}

export class CinemaNotFoundError extends Error {
  constructor() {
    super("Cinema not found");
    this.name = "CinemaNotFoundError";
  }
}

export class ShowtimeNotFoundError extends Error {
  constructor() {
    super("Showtime not found");
    this.name = "ShowtimeNotFoundError";
  }
}

interface ShowtimeItem {
  id: string;
  startsAt: string;
  screen: string;
  priceCents: number;
  currency: string;
  status: ShowtimeStatus;
}

interface MovieSummary {
  tmdbId: number;
  title: string;
  posterUrl: string | null;
}

interface CinemaSummary {
  id: string;
  name: string;
  area: string;
}

interface MovieShowtimesResult {
  movie: MovieSummary;
  from: string;
  days: number;
  dates: Array<{
    date: string;
    cinemas: Array<{ cinema: CinemaSummary; showtimes: ShowtimeItem[] }>;
  }>;
}

interface CinemaShowtimesResult {
  cinema: CinemaSummary;
  date: string;
  films: Array<{ movie: MovieSummary; showtimes: ShowtimeItem[] }>;
}

export interface CatalogueServiceOptions {
  repository: CatalogueRepository;
  cacheStore?: CacheStore;
  now?: () => Date;
}

function toShowtimeItem(row: ShowtimeRow): ShowtimeItem {
  return {
    id: row.id,
    startsAt: row.startsAt.toISOString(),
    screen: row.screenName,
    priceCents: row.priceCents,
    currency: row.currency,
    status: row.status,
  };
}

function groupByCinema(rows: ShowtimeRow[]) {
  const groups = new Map<string, { cinema: CinemaSummary; showtimes: ShowtimeItem[] }>();
  for (const row of rows) {
    let group = groups.get(row.cinemaId);
    if (group === undefined) {
      group = {
        cinema: { id: row.cinemaId, name: row.cinemaName, area: row.cinemaArea },
        showtimes: [],
      };
      groups.set(row.cinemaId, group);
    }
    group.showtimes.push(toShowtimeItem(row));
  }

  return [...groups.values()].sort((a, b) => a.cinema.name.localeCompare(b.cinema.name));
}

function groupByFilm(rows: ShowtimeRow[]) {
  const groups = new Map<string, { movie: MovieSummary; showtimes: ShowtimeItem[] }>();
  for (const row of rows) {
    let group = groups.get(row.movieId);
    if (group === undefined) {
      group = {
        movie: {
          tmdbId: row.movieTmdbId,
          title: row.movieTitle,
          posterUrl: row.moviePosterUrl,
        },
        showtimes: [],
      };
      groups.set(row.movieId, group);
    }
    group.showtimes.push(toShowtimeItem(row));
  }

  return [...groups.values()].sort((a, b) => a.movie.title.localeCompare(b.movie.title));
}

function laterOf(first: Date, second: Date): Date {
  return first.getTime() > second.getTime() ? first : second;
}

export function createCatalogueService(options: CatalogueServiceOptions) {
  const { repository, cacheStore } = options;
  const now = options.now ?? (() => new Date());

  async function getLayout(screenId: string): Promise<ScreenLayout | undefined> {
    const key = layoutCacheKey(screenId);
    if (cacheStore !== undefined) {
      const cached = await readCacheJson<ScreenLayout>(cacheStore, key);
      if (cached !== undefined) {
        return cached;
      }
    }

    const layout = await repository.getScreenLayout(screenId);
    if (layout !== undefined && cacheStore !== undefined) {
      await writeCacheJson(cacheStore, key, layout, LAYOUT_TTL_SECONDS);
    }
    return layout;
  }

  async function listCinemas() {
    return { cinemas: await repository.listCinemas() };
  }

  async function movieShowtimes(tmdbId: number, from?: string, days?: number) {
    const fromDate = from ?? todayLagosDate(now());
    const dayCount = days ?? 7;
    const key = movieShowtimesCacheKey(tmdbId, fromDate, dayCount);

    if (cacheStore !== undefined) {
      const cached = await readCacheJson<MovieShowtimesResult>(cacheStore, key);
      if (cached !== undefined) {
        return cached;
      }
    }

    const movie = await repository.findMovieByTmdbId(tmdbId);
    if (movie === undefined) {
      throw new MovieNotFoundError();
    }

    const range = lagosDateRangeUtc(fromDate, dayCount);
    const start = laterOf(range.start, now());
    const rows = await repository.listShowtimesByMovie(movie.id, start, range.end);

    const result: MovieShowtimesResult = {
      movie: {
        tmdbId: movie.tmdbId,
        title: movie.title,
        posterUrl: movie.posterUrl,
      },
      from: fromDate,
      days: dayCount,
      dates: groupByLagosDate(rows).map((group) => ({
        date: group.date,
        cinemas: groupByCinema(group.items),
      })),
    };

    if (cacheStore !== undefined) {
      await writeCacheJson(cacheStore, key, result, SHOWTIME_LIST_TTL_SECONDS);
    }
    return result;
  }

  async function cinemaShowtimes(cinemaId: string, date?: string) {
    const dateValue = date ?? todayLagosDate(now());
    const key = cinemaShowtimesCacheKey(cinemaId, dateValue);

    if (cacheStore !== undefined) {
      const cached = await readCacheJson<CinemaShowtimesResult>(cacheStore, key);
      if (cached !== undefined) {
        return cached;
      }
    }

    const cinema = await repository.findCinema(cinemaId);
    if (cinema === undefined) {
      throw new CinemaNotFoundError();
    }

    const range = lagosDateRangeUtc(dateValue, 1);
    const start = laterOf(range.start, now());
    const rows = await repository.listShowtimesByCinema(cinemaId, start, range.end);

    const result: CinemaShowtimesResult = {
      cinema: { id: cinema.id, name: cinema.name, area: cinema.area },
      date: dateValue,
      films: groupByFilm(rows),
    };

    if (cacheStore !== undefined) {
      await writeCacheJson(cacheStore, key, result, SHOWTIME_LIST_TTL_SECONDS);
    }
    return result;
  }

  async function seatMap(showtimeId: string) {
    const showtime = await repository.findShowtime(showtimeId);
    if (showtime === undefined) {
      throw new ShowtimeNotFoundError();
    }

    const layout = await getLayout(showtime.screenId);
    if (layout === undefined) {
      throw new ShowtimeNotFoundError();
    }

    return {
      showtime: {
        id: showtime.id,
        startsAt: showtime.startsAt.toISOString(),
        priceCents: showtime.priceCents,
        currency: showtime.currency,
        status: showtime.status,
        movie: {
          tmdbId: showtime.movieTmdbId,
          title: showtime.movieTitle,
          posterUrl: showtime.moviePosterUrl,
        },
        cinema: {
          id: showtime.cinemaId,
          name: showtime.cinemaName,
          area: showtime.cinemaArea,
        },
        screen: { id: showtime.screenId, name: showtime.screenName },
      },
      layout,
    };
  }

  return { listCinemas, movieShowtimes, cinemaShowtimes, seatMap };
}

export type CatalogueService = ReturnType<typeof createCatalogueService>;
