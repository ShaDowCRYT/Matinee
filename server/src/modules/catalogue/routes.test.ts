import express from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";

import { createCatalogueRouter } from "./routes.js";
import {
  CinemaNotFoundError,
  MovieNotFoundError,
  ShowtimeNotFoundError,
  type CatalogueService,
} from "./service.js";

const SHOWTIME_ID = "11111111-1111-4111-8111-111111111111";
const CINEMA_ID = "33333333-3333-4333-8333-333333333333";

async function withServer(app: express.Express) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

function makeApp(overrides: Partial<CatalogueService> = {}) {
  const service: CatalogueService = {
    listCinemas: vi.fn(async () => ({ cinemas: [] })),
    movieShowtimes: vi.fn(async () => ({
      movie: { tmdbId: 100, title: "Test Film", posterUrl: null },
      from: "2026-12-11",
      days: 7,
      dates: [],
    })),
    cinemaShowtimes: vi.fn(async () => ({
      cinema: { id: CINEMA_ID, name: "Marigold Screenhouse", area: "Lekki" },
      date: "2026-12-11",
      films: [],
    })),
    seatMap: vi.fn(async () => ({
      showtime: {
        id: SHOWTIME_ID,
        startsAt: "2026-12-11T10:00:00.000Z",
        priceCents: 600,
        currency: "USD",
        status: "scheduled" as const,
        movie: { tmdbId: 100, title: "Test Film", posterUrl: null },
        cinema: { id: CINEMA_ID, name: "Marigold Screenhouse", area: "Lekki" },
        screen: { id: "22222222-2222-4222-8222-222222222222", name: "Screen 1" },
      },
      layout: { rows: 10, cols: 15, seats: [] },
    })),
    ...overrides,
  };

  const app = express();
  app.use(createCatalogueRouter(service));
  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const typed = error as {
        status?: number;
        message?: string;
        code?: string;
        headers?: Record<string, string>;
      };
      for (const [name, value] of Object.entries(typed.headers ?? {})) {
        res.setHeader(name, value);
      }
      res.status(typed.status ?? 500).json({
        error: typed.message ?? "error",
        code: typed.code ?? "ERROR",
      });
    },
  );

  return { app, service };
}

describe("catalogue routes", () => {
  it("rejects a non-numeric film id with 400", async () => {
    const { app } = makeApp();
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/movies/abc/showtimes`);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe("INVALID_REQUEST");
    } finally {
      await server.close();
    }
  });

  it("rejects an impossible date with 400", async () => {
    const { app } = makeApp();
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/movies/100/showtimes?from=2026-02-30`);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe("INVALID_REQUEST");
    } finally {
      await server.close();
    }
  });

  it("rejects days outside 1 to 7 with 400", async () => {
    const { app } = makeApp();
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/movies/100/showtimes?days=9`);
      expect(res.status).toBe(400);
    } finally {
      await server.close();
    }
  });

  it("rejects a non-uuid cinema id with 400", async () => {
    const { app } = makeApp();
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/cinemas/not-a-uuid/showtimes`);
      expect(res.status).toBe(400);
    } finally {
      await server.close();
    }
  });

  it("returns 404 MOVIE_NOT_FOUND for an unknown film", async () => {
    const { app } = makeApp({
      movieShowtimes: vi.fn(async () => {
        throw new MovieNotFoundError();
      }),
    });
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/movies/999/showtimes`);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { code: string }).code).toBe("MOVIE_NOT_FOUND");
    } finally {
      await server.close();
    }
  });

  it("returns 404 CINEMA_NOT_FOUND for an unknown cinema", async () => {
    const { app } = makeApp({
      cinemaShowtimes: vi.fn(async () => {
        throw new CinemaNotFoundError();
      }),
    });
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/cinemas/${CINEMA_ID}/showtimes`);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { code: string }).code).toBe("CINEMA_NOT_FOUND");
    } finally {
      await server.close();
    }
  });

  it("returns 404 SHOWTIME_NOT_FOUND for an unknown showtime", async () => {
    const { app } = makeApp({
      seatMap: vi.fn(async () => {
        throw new ShowtimeNotFoundError();
      }),
    });
    const server = await withServer(app);
    try {
      const res = await fetch(
        `${server.url}/showtimes/00000000-0000-0000-0000-000000000000/seat-map`,
      );
      expect(res.status).toBe(404);
      expect(((await res.json()) as { code: string }).code).toBe("SHOWTIME_NOT_FOUND");
    } finally {
      await server.close();
    }
  });

  it("returns the showtime summary and layout for a seat map", async () => {
    const { app } = makeApp();
    const server = await withServer(app);
    try {
      const res = await fetch(`${server.url}/showtimes/${SHOWTIME_ID}/seat-map`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        showtime: { priceCents: number; status: string };
        layout: { rows: number; cols: number };
      };
      expect(body.showtime.priceCents).toBe(600);
      expect(body.showtime.status).toBe("scheduled");
      expect(body.layout.rows).toBe(10);
    } finally {
      await server.close();
    }
  });
});
