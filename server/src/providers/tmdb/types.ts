export interface MovieSummary {
  id: number;
  title: string;
  overview: string;
  releaseDate: string | null;
  rating: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
}

export interface CastMember {
  name: string;
  character: string;
  profileUrl: string | null;
}

export interface Genre {
  id: number;
  name: string;
}

export interface Movie extends MovieSummary {
  runtimeMinutes: number | null;
  tagline: string;
  cast: CastMember[];
}

export interface MoviePage {
  page: number;
  totalPages: number;
  results: MovieSummary[];
}

export interface TmdbServiceResult<T> {
  data: T;
  stale: boolean;
}
