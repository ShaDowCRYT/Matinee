// Copied from rota: app/src/api/types.ts (9eb0544). Changes: none.
export type FetchResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
};

export type FetchLike = (path: string, init?: RequestInit) => Promise<FetchResponse>;

// Mirrored from server/src/providers/tmdb/types.ts
export type CastMember = {
  name: string;
  character: string;
  profileUrl: string | null;
};

export type MovieSummary = {
  id: number;
  title: string;
  overview: string;
  releaseDate: string | null;
  rating: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
};

export type Movie = MovieSummary & {
  runtimeMinutes: number | null;
  tagline: string;
  cast: CastMember[];
  certification?: string | null;
};

export type MoviePage = {
  page: number;
  totalPages: number;
  results: MovieSummary[];
};

export type MoviesResponse<T> = {
  data: T;
  stale: boolean;
};

// Mirrored from server/src/modules/catalogue/service.ts & types.ts
export type ShowtimeStatus = "scheduled" | "cancelled";

export type ShowtimeItem = {
  id: string;
  startsAt: string;
  screen: string;
  priceCents: number;
  currency: string;
  status: ShowtimeStatus;
};

export type CatalogueMovieSummary = {
  tmdbId: number;
  title: string;
  posterUrl: string | null;
};

export type CinemaSummary = {
  id: string;
  name: string;
  area: string;
};

export type ShowtimeCinemaGroup = {
  cinema: CinemaSummary;
  showtimes: ShowtimeItem[];
};

export type ShowtimeDateGroup = {
  date: string;
  cinemas: ShowtimeCinemaGroup[];
};

export type MovieShowtimesResult = {
  movie: CatalogueMovieSummary;
  from: string;
  days: number;
  dates: ShowtimeDateGroup[];
};
