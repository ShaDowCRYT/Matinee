import type { SeatType } from "./layout.js";

export type ShowtimeStatus = "scheduled" | "cancelled";

export interface CinemaRow {
  id: string;
  name: string;
  area: string;
}

export interface MovieRow {
  id: string;
  tmdbId: number;
  title: string;
  posterUrl: string | null;
}

export interface ShowtimeRow {
  id: string;
  startsAt: Date;
  priceCents: number;
  currency: string;
  status: ShowtimeStatus;
  screenId: string;
  screenName: string;
  cinemaId: string;
  cinemaName: string;
  cinemaArea: string;
  movieId: string;
  movieTmdbId: number;
  movieTitle: string;
  moviePosterUrl: string | null;
}

export interface SeatRow {
  id: string;
  rowLabel: string;
  seatNumber: number;
  gridRow: number;
  gridCol: number;
  type: SeatType;
}

export interface ScreenLayout {
  rows: number;
  cols: number;
  seats: SeatRow[];
}

export interface CatalogueRepository {
  listCinemas(): Promise<CinemaRow[]>;
  findCinema(id: string): Promise<CinemaRow | undefined>;
  findMovieByTmdbId(tmdbId: number): Promise<MovieRow | undefined>;
  listShowtimesByMovie(movieId: string, start: Date, end: Date): Promise<ShowtimeRow[]>;
  listShowtimesByCinema(cinemaId: string, start: Date, end: Date): Promise<ShowtimeRow[]>;
  findShowtime(id: string): Promise<ShowtimeRow | undefined>;
  getScreenLayout(screenId: string): Promise<ScreenLayout | undefined>;
}
