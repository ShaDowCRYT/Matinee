import type { TmdbService } from "../../providers/tmdb/index.js";

export function createMoviesService(tmdb: TmdbService) {
  return {
    nowPlaying: (page: number) => tmdb.nowPlaying(page),
    upcoming: (page: number) => tmdb.upcoming(page),
    search: (query: string, page: number) => tmdb.search(query, page),
    movie: (id: number) => tmdb.movie(id),
  };
}

export type MoviesService = ReturnType<typeof createMoviesService>;
