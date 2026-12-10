import { Router } from "express";

import { HttpError } from "../../lib/errors.js";
import { TmdbNotFoundError, TmdbUnavailableError } from "../../providers/tmdb/index.js";
import { movieIdSchema, pageQuerySchema, searchQueryInputSchema } from "./schema.js";
import type { MoviesService } from "./service.js";

function parseOrBadRequest<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
  }
  return parsed.data;
}

export function createMoviesRouter(service: MoviesService): Router {
  const router = Router();

  router.get("/movies/now-playing", async (req, res, next) => {
    try {
      const query = parseOrBadRequest(pageQuerySchema, req.query);
      res.json(await service.nowPlaying(query.page ?? 1));
    } catch (error) {
      next(error);
    }
  });

  router.get("/movies/upcoming", async (req, res, next) => {
    try {
      const query = parseOrBadRequest(pageQuerySchema, req.query);
      res.json(await service.upcoming(query.page ?? 1));
    } catch (error) {
      next(error);
    }
  });

  router.get("/movies/search", async (req, res, next) => {
    try {
      const query = parseOrBadRequest(searchQueryInputSchema, req.query);
      res.json(await service.search(query.q, query.page ?? 1));
    } catch (error) {
      next(error);
    }
  });

  router.get("/movies/:id", async (req, res, next) => {
    try {
      const id = parseOrBadRequest(movieIdSchema, req.params.id);
      res.json(await service.movie(id));
    } catch (error) {
      next(error);
    }
  });

  router.use((error: unknown, _req: unknown, _res: unknown, next: (err: unknown) => void) => {
    if (error instanceof TmdbNotFoundError) {
      next(new HttpError(404, "Movie not found", "MOVIE_NOT_FOUND"));
      return;
    }
    if (error instanceof TmdbUnavailableError) {
      next(new HttpError(503, "TMDB unavailable", "TMDB_UNAVAILABLE", { "Retry-After": "30" }));
      return;
    }
    next(error);
  });

  return router;
}
