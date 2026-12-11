import { count, sql } from "drizzle-orm";

import { env } from "../src/config/env.js";
import type { Database } from "../src/db/client.js";
import { closePool, getDatabase } from "../src/db/pool.js";
import { cinemas, movies, screens, seats, showtimes } from "../src/db/schema.js";
import { closeRedis, getRedis } from "../src/lib/redis.js";
import {
  addDays,
  lagosLocalToUtc,
  todayLagosDate,
} from "../src/modules/catalogue/dates.js";
import {
  generateSeatLayout,
  LARGE_SCREEN_LAYOUT,
  type SeatLayoutSpec,
  SMALL_SCREEN_LAYOUT,
} from "../src/modules/catalogue/layout.js";
import { createTmdbClient, createTmdbService } from "../src/providers/tmdb/index.js";
import { logDatabaseError } from "./safeDatabaseError.js";

interface ScreenSeed {
  name: string;
  layout: SeatLayoutSpec;
}

interface CinemaSeed {
  name: string;
  area: string;
  address: string;
  screens: ScreenSeed[];
}

const CINEMA_SEEDS: CinemaSeed[] = [
  {
    name: "Marigold Screenhouse",
    area: "Lekki",
    address: "14 Palmview Avenue",
    screens: [
      { name: "Screen 1", layout: LARGE_SCREEN_LAYOUT },
      { name: "Screen 2", layout: SMALL_SCREEN_LAYOUT },
    ],
  },
  {
    name: "Cobalt Cinema Hall",
    area: "Ikeja",
    address: "6 Harmony Close",
    screens: [
      { name: "Screen 1", layout: SMALL_SCREEN_LAYOUT },
      { name: "Screen 2", layout: SMALL_SCREEN_LAYOUT },
    ],
  },
  {
    name: "Palmline Picture House",
    area: "Victoria Island",
    address: "27 Lagoon Drive",
    screens: [
      { name: "Screen 1", layout: SMALL_SCREEN_LAYOUT },
      { name: "Screen 2", layout: SMALL_SCREEN_LAYOUT },
    ],
  },
];

const SLOTS = [
  { hour: 11, minute: 0, priceCents: 600 },
  { hour: 14, minute: 0, priceCents: 600 },
  { hour: 17, minute: 30, priceCents: 900 },
  { hour: 20, minute: 45, priceCents: 1200 },
] as const;

const DAYS = 7;
const CURRENCY = "USD";
const TOP_FILMS = 8;

async function syncFilms(db: Database): Promise<string[]> {
  if (env.TMDB_API_READ_TOKEN === undefined) {
    throw new Error("TMDB_API_READ_TOKEN is required to seed films");
  }

  const redis = getRedis(env.REDIS_URL);
  const tmdb = createTmdbService({
    client: createTmdbClient({
      baseUrl: env.TMDB_BASE_URL,
      token: env.TMDB_API_READ_TOKEN,
    }),
    cacheStore: {
      get: (key) => redis.get(key),
      set: (key, value, mode, seconds) => redis.set(key, value, mode, seconds),
      del: (...keys) => redis.del(...keys),
    },
    imageBaseUrl: env.TMDB_IMAGE_BASE_URL,
    region: env.TMDB_REGION,
    language: env.TMDB_LANGUAGE,
  });

  const nowPlaying = await tmdb.nowPlaying(1);
  const films = nowPlaying.data.results.slice(0, TOP_FILMS);
  if (films.length === 0) {
    throw new Error("TMDB now-playing returned no films");
  }

  const rows = [];
  for (const film of films) {
    const detail = await tmdb.movie(film.id);
    const movie = detail.data;
    rows.push({
      tmdbId: movie.id,
      title: movie.title,
      posterUrl: movie.posterUrl,
      backdropUrl: movie.backdropUrl,
      runtimeMinutes: movie.runtimeMinutes,
      rating: movie.rating.toFixed(1),
      syncedAt: new Date(),
    });
  }

  const saved = await db
    .insert(movies)
    .values(rows)
    .onConflictDoUpdate({
      target: movies.tmdbId,
      set: {
        title: sql`excluded.title`,
        posterUrl: sql`excluded.poster_url`,
        backdropUrl: sql`excluded.backdrop_url`,
        runtimeMinutes: sql`excluded.runtime_minutes`,
        rating: sql`excluded.rating`,
        syncedAt: sql`excluded.synced_at`,
      },
    })
    .returning({ id: movies.id, tmdbId: movies.tmdbId });

  const idByTmdbId = new Map(saved.map((row) => [row.tmdbId, row.id]));
  return films.map((film) => {
    const id = idByTmdbId.get(film.id);
    if (id === undefined) {
      throw new Error(`missing movies row for tmdb id ${film.id}`);
    }
    return id;
  });
}

interface ScreenRecord {
  id: string;
  name: string;
  cinemaIndex: number;
}

async function seedCinemas(db: Database): Promise<ScreenRecord[]> {
  const records: ScreenRecord[] = [];

  for (const [cinemaIndex, cinemaSeed] of CINEMA_SEEDS.entries()) {
    const cinemaRows = await db
      .insert(cinemas)
      .values({
        name: cinemaSeed.name,
        area: cinemaSeed.area,
        address: cinemaSeed.address,
      })
      .onConflictDoUpdate({
        target: cinemas.name,
        set: {
          area: sql`excluded.area`,
          address: sql`excluded.address`,
        },
      })
      .returning({ id: cinemas.id });

    const cinemaId = cinemaRows[0]?.id;
    if (cinemaId === undefined) {
      throw new Error(`missing cinemas row for ${cinemaSeed.name}`);
    }

    for (const screenSeed of cinemaSeed.screens) {
      const layout = generateSeatLayout(screenSeed.layout);
      const screenRows = await db
        .insert(screens)
        .values({
          cinemaId,
          name: screenSeed.name,
          rows: layout.rows,
          cols: layout.cols,
        })
        .onConflictDoUpdate({
          target: [screens.cinemaId, screens.name],
          set: {
            rows: sql`excluded.rows`,
            cols: sql`excluded.cols`,
          },
        })
        .returning({ id: screens.id });

      const screenId = screenRows[0]?.id;
      if (screenId === undefined) {
        throw new Error(`missing screens row for ${cinemaSeed.name} ${screenSeed.name}`);
      }

      await db
        .insert(seats)
        .values(
          layout.seats.map((seat) => ({
            screenId,
            rowLabel: seat.rowLabel,
            seatNumber: seat.seatNumber,
            gridRow: seat.gridRow,
            gridCol: seat.gridCol,
            type: seat.type,
          })),
        )
        .onConflictDoUpdate({
          target: [seats.screenId, seats.rowLabel, seats.seatNumber],
          set: {
            gridRow: sql`excluded.grid_row`,
            gridCol: sql`excluded.grid_col`,
            type: sql`excluded.type`,
          },
        });

      records.push({ id: screenId, name: screenSeed.name, cinemaIndex });
    }
  }

  return records;
}

function buildShowtimeRows(screenRecords: ScreenRecord[], movieIds: string[]) {
  const largeScreen = screenRecords.find(
    (screen) => screen.cinemaIndex === 0 && screen.name === "Screen 1",
  );
  if (largeScreen === undefined) {
    throw new Error("large screen is missing from the seed");
  }
  if (movieIds[0] === undefined) {
    throw new Error("no films available for showtimes");
  }

  const smallScreens = screenRecords.filter((screen) => screen.id !== largeScreen.id);
  const startDate = todayLagosDate();
  const rows: Array<{
    movieId: string;
    screenId: string;
    startsAt: Date;
    priceCents: number;
    currency: string;
  }> = [];

  for (let day = 0; day < DAYS; day += 1) {
    const date = addDays(startDate, day);

    for (const slot of SLOTS) {
      rows.push({
        movieId: movieIds[0],
        screenId: largeScreen.id,
        startsAt: lagosLocalToUtc(date, slot.hour, slot.minute),
        priceCents: slot.priceCents,
        currency: CURRENCY,
      });
    }

    let flatIndex = 0;
    for (const screen of smallScreens) {
      for (const slot of SLOTS) {
        const filmIndex = (flatIndex + day) % movieIds.length;
        const movieId = movieIds[filmIndex];
        if (movieId === undefined) {
          throw new Error("film rotation index out of range");
        }
        rows.push({
          movieId,
          screenId: screen.id,
          startsAt: lagosLocalToUtc(date, slot.hour, slot.minute),
          priceCents: slot.priceCents,
          currency: CURRENCY,
        });
        flatIndex += 1;
      }
    }
  }

  return rows;
}

async function seedShowtimes(db: Database, rows: ReturnType<typeof buildShowtimeRows>): Promise<void> {
  await db
    .insert(showtimes)
    .values(rows)
    .onConflictDoNothing({ target: [showtimes.screenId, showtimes.startsAt] });
}

async function printCounts(db: Database): Promise<void> {
  const [cinemaRow] = await db.select({ value: count() }).from(cinemas);
  const [screenRow] = await db.select({ value: count() }).from(screens);
  const [seatRow] = await db.select({ value: count() }).from(seats);
  const [movieRow] = await db.select({ value: count() }).from(movies);
  const [showtimeRow] = await db.select({ value: count() }).from(showtimes);

  process.stdout.write(`cinemas: ${Number(cinemaRow?.value ?? 0)}\n`);
  process.stdout.write(`screens: ${Number(screenRow?.value ?? 0)}\n`);
  process.stdout.write(`seats: ${Number(seatRow?.value ?? 0)}\n`);
  process.stdout.write(`movies: ${Number(movieRow?.value ?? 0)}\n`);
  process.stdout.write(`showtimes: ${Number(showtimeRow?.value ?? 0)}\n`);
}

async function main(): Promise<void> {
  const db = getDatabase();
  const movieIds = await syncFilms(db);
  const screenRecords = await seedCinemas(db);
  const showtimeRows = buildShowtimeRows(screenRecords, movieIds);
  await seedShowtimes(db, showtimeRows);
  await printCounts(db);
}

try {
  await main();
} catch (error) {
  logDatabaseError("seed_error", error);
  process.exitCode = 1;
} finally {
  await closeRedis();
  await closePool();
}
