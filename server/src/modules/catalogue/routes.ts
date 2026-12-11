import { Router } from "express";

import { HttpError } from "../../lib/errors.js";
import {
  cinemaShowtimesQuerySchema,
  movieShowtimesQuerySchema,
  tmdbIdParamSchema,
  uuidParamSchema,
} from "./schema.js";
import {
  CinemaNotFoundError,
  MovieNotFoundError,
  ShowtimeNotFoundError,
  type CatalogueService,
} from "./service.js";

function parseOrBadRequest<T>(
  schema: {
    safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
  value: unknown,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid request", "INVALID_REQUEST");
  }
  return parsed.data;
}

export function createCatalogueRouter(service: CatalogueService): Router {
  const router = Router();

  router.get("/cinemas", async (_req, res, next) => {
    try {
      res.json(await service.listCinemas());
    } catch (error) {
      next(error);
    }
  });

  router.get("/cinemas/:id/showtimes", async (req, res, next) => {
    try {
      const id = parseOrBadRequest(uuidParamSchema, req.params.id);
      const query = parseOrBadRequest(cinemaShowtimesQuerySchema, req.query);
      res.json(await service.cinemaShowtimes(id, query.date));
    } catch (error) {
      next(error);
    }
  });

  router.get("/movies/:tmdbId/showtimes", async (req, res, next) => {
    try {
      const tmdbId = parseOrBadRequest(tmdbIdParamSchema, req.params.tmdbId);
      const query = parseOrBadRequest(movieShowtimesQuerySchema, req.query);
      res.json(await service.movieShowtimes(tmdbId, query.from, query.days));
    } catch (error) {
      next(error);
    }
  });

  router.get("/showtimes/:id/seat-map", async (req, res, next) => {
    try {
      const id = parseOrBadRequest(uuidParamSchema, req.params.id);
      res.json(await service.seatMap(id));
    } catch (error) {
      next(error);
    }
  });

  router.use(
    (error: unknown, _req: unknown, _res: unknown, next: (err: unknown) => void) => {
      if (error instanceof MovieNotFoundError) {
        next(new HttpError(404, "Movie not found", "MOVIE_NOT_FOUND"));
        return;
      }
      if (error instanceof CinemaNotFoundError) {
        next(new HttpError(404, "Cinema not found", "CINEMA_NOT_FOUND"));
        return;
      }
      if (error instanceof ShowtimeNotFoundError) {
        next(new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND"));
        return;
      }
      next(error);
    },
  );

  return router;
}
