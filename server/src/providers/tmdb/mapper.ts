import { z } from "zod";

import type { CastMember, Genre, Movie, MoviePage, MovieSummary } from "./types.js";

export class TmdbShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TmdbShapeError";
  }
}

export class TmdbNotFoundError extends Error {
  constructor(message = "Movie not found") {
    super(message);
    this.name = "TmdbNotFoundError";
  }
}

export class TmdbUnavailableError extends Error {
  constructor(message = "TMDB unavailable") {
    super(message);
    this.name = "TmdbUnavailableError";
  }
}

export interface ImageConfig {
  imageBaseUrl: string;
}

const tmdbGenreSchema = z.object({ id: z.number().int(), name: z.string() });
const tmdbListItemSchema = z.object({
  id: z.number().int(),
  title: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  overview: z.string().nullable().optional(),
  release_date: z.string().nullable().optional(),
  first_air_date: z.string().nullable().optional(),
  vote_average: z.number().nullable().optional(),
  poster_path: z.string().nullable(),
  backdrop_path: z.string().nullable(),
  genre_ids: z.array(z.number().int()).optional(),
  genres: z.array(tmdbGenreSchema).optional(),
});
const tmdbMovieListSchema = z.object({
  page: z.number().int(),
  total_pages: z.number().int(),
  results: z.array(tmdbListItemSchema),
});
const tmdbCreditsSchema = z.object({
  cast: z
    .array(
      z.object({
        name: z.string(),
        character: z.string().nullable().optional(),
        profile_path: z.string().nullable(),
      }),
    )
    .optional(),
});
const tmdbMovieDetailSchema = tmdbListItemSchema.extend({
  runtime: z.number().int().nullable().optional(),
  tagline: z.string().nullable().optional(),
  credits: tmdbCreditsSchema.optional(),
});
const tmdbGenreListSchema = z.object({ genres: z.array(tmdbGenreSchema) });

type TmdbListItem = z.infer<typeof tmdbListItemSchema>;
type TmdbMovieDetail = z.infer<typeof tmdbMovieDetailSchema>;

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new TmdbShapeError(`Invalid TMDB ${label} response`);
  }
  return parsed.data;
}

export function buildImageUrl(
  baseUrl: string,
  path: string | null | undefined,
  size: string,
): string | null {
  if (!path) return null;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${baseUrl.replace(/\/$/, "")}/${size}${normalizedPath}`;
}

function mapSummary(
  item: TmdbListItem,
  cfg: ImageConfig,
  genreNamesById: Map<number, string>,
  imageSize: { poster: string; backdrop: string },
): MovieSummary {
  const names =
    item.genres?.map((g) => g.name) ??
    (item.genre_ids ?? [])
      .map((id) => genreNamesById.get(id))
      .filter((name): name is string => typeof name === "string");

  return {
    id: item.id,
    title: item.title ?? item.name ?? "Untitled",
    overview: item.overview ?? "",
    releaseDate: item.release_date ?? item.first_air_date ?? null,
    rating: item.vote_average ?? 0,
    posterUrl: buildImageUrl(cfg.imageBaseUrl, item.poster_path, imageSize.poster),
    backdropUrl: buildImageUrl(cfg.imageBaseUrl, item.backdrop_path, imageSize.backdrop),
    genres: names,
  };
}

export function mapGenreList(value: unknown): Genre[] {
  return parseOrThrow(tmdbGenreListSchema, value, "genre list").genres;
}

export function mapMoviePage(
  value: unknown,
  cfg: ImageConfig,
  genreNamesById: Map<number, string>,
): MoviePage {
  const page = parseOrThrow(tmdbMovieListSchema, value, "movie list");
  return {
    page: page.page,
    totalPages: page.total_pages,
    results: page.results.map((item) =>
      mapSummary(item, cfg, genreNamesById, { poster: "w342", backdrop: "w780" }),
    ),
  };
}

export function mapMovieDetail(
  value: unknown,
  cfg: ImageConfig,
  genreNamesById: Map<number, string>,
): Movie {
  const detail: TmdbMovieDetail = parseOrThrow(tmdbMovieDetailSchema, value, "movie detail");
  const summary = mapSummary(detail, cfg, genreNamesById, { poster: "w500", backdrop: "w1280" });
  const cast: CastMember[] = (detail.credits?.cast ?? []).slice(0, 12).map((member) => ({
    name: member.name,
    character: member.character ?? "",
    profileUrl: buildImageUrl(cfg.imageBaseUrl, member.profile_path, "w185"),
  }));

  return {
    ...summary,
    runtimeMinutes: detail.runtime ?? null,
    tagline: detail.tagline ?? "",
    cast,
  };
}
