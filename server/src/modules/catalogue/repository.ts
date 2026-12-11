import { and, asc, eq, gte, lt } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { chooseRead } from "../../db/readRouting.js";
import { cinemas, movies, screens, seats, showtimes } from "../../db/schema.js";
import type {
  CatalogueRepository,
  CinemaRow,
  MovieRow,
  ScreenLayout,
  ShowtimeRow,
} from "./types.js";

const cinemaColumns = {
  id: cinemas.id,
  name: cinemas.name,
  area: cinemas.area,
};

const showtimeColumns = {
  id: showtimes.id,
  startsAt: showtimes.startsAt,
  priceCents: showtimes.priceCents,
  currency: showtimes.currency,
  status: showtimes.status,
  screenId: showtimes.screenId,
  screenName: screens.name,
  cinemaId: cinemas.id,
  cinemaName: cinemas.name,
  cinemaArea: cinemas.area,
  movieId: movies.id,
  movieTmdbId: movies.tmdbId,
  movieTitle: movies.title,
  moviePosterUrl: movies.posterUrl,
};

export function createCatalogueRepository(
  db: Database,
  readDb: Database = db,
): CatalogueRepository {
  function reader(): Database {
    return chooseRead(readDb, db);
  }

  function showtimeQuery() {
    return reader()
      .select(showtimeColumns)
      .from(showtimes)
      .innerJoin(screens, eq(showtimes.screenId, screens.id))
      .innerJoin(cinemas, eq(screens.cinemaId, cinemas.id))
      .innerJoin(movies, eq(showtimes.movieId, movies.id));
  }

  return {
    async listCinemas(): Promise<CinemaRow[]> {
      return reader().select(cinemaColumns).from(cinemas).orderBy(asc(cinemas.name));
    },

    async findCinema(id): Promise<CinemaRow | undefined> {
      const rows = await reader()
        .select(cinemaColumns)
        .from(cinemas)
        .where(eq(cinemas.id, id))
        .limit(1);
      return rows[0];
    },

    async findMovieByTmdbId(tmdbId): Promise<MovieRow | undefined> {
      const rows = await reader()
        .select({
          id: movies.id,
          tmdbId: movies.tmdbId,
          title: movies.title,
          posterUrl: movies.posterUrl,
        })
        .from(movies)
        .where(eq(movies.tmdbId, tmdbId))
        .limit(1);
      return rows[0];
    },

    async listShowtimesByMovie(movieId, start, end): Promise<ShowtimeRow[]> {
      return showtimeQuery()
        .where(
          and(
            eq(showtimes.movieId, movieId),
            gte(showtimes.startsAt, start),
            lt(showtimes.startsAt, end),
          ),
        )
        .orderBy(asc(showtimes.startsAt));
    },

    async listShowtimesByCinema(cinemaId, start, end): Promise<ShowtimeRow[]> {
      return showtimeQuery()
        .where(
          and(
            eq(cinemas.id, cinemaId),
            gte(showtimes.startsAt, start),
            lt(showtimes.startsAt, end),
          ),
        )
        .orderBy(asc(showtimes.startsAt));
    },

    async findShowtime(id): Promise<ShowtimeRow | undefined> {
      const rows = await showtimeQuery().where(eq(showtimes.id, id)).limit(1);
      return rows[0];
    },

    async getScreenLayout(screenId): Promise<ScreenLayout | undefined> {
      const screenRows = await reader()
        .select({ rows: screens.rows, cols: screens.cols })
        .from(screens)
        .where(eq(screens.id, screenId))
        .limit(1);

      const screen = screenRows[0];
      if (screen === undefined) {
        return undefined;
      }

      const seatRows = await reader()
        .select({
          id: seats.id,
          rowLabel: seats.rowLabel,
          seatNumber: seats.seatNumber,
          gridRow: seats.gridRow,
          gridCol: seats.gridCol,
          type: seats.type,
        })
        .from(seats)
        .where(eq(seats.screenId, screenId))
        .orderBy(asc(seats.gridRow), asc(seats.gridCol));

      return { rows: screen.rows, cols: screen.cols, seats: seatRows };
    },
  };
}

export type { CatalogueRepository } from "./types.js";
