const PREFIX = "catalogue:v1";

export const LAYOUT_TTL_SECONDS = 24 * 60 * 60;
export const SHOWTIME_LIST_TTL_SECONDS = 5 * 60;
export const SHOWTIME_CACHE_PREFIX = `${PREFIX}:showtimes:`;

export function layoutCacheKey(screenId: string): string {
  return `${PREFIX}:layout:${screenId}`;
}

export function movieShowtimesCacheKey(tmdbId: number, from: string, days: number): string {
  return `${SHOWTIME_CACHE_PREFIX}movie:${tmdbId}:${from}:${days}`;
}

export function cinemaShowtimesCacheKey(cinemaId: string, date: string): string {
  return `${SHOWTIME_CACHE_PREFIX}cinema:${cinemaId}:${date}`;
}
