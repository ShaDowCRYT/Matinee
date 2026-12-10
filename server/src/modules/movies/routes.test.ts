import { describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";

import { createMoviesRouter } from "./routes.js";
import { TmdbNotFoundError, TmdbUnavailableError } from "../../providers/tmdb/index.js";
import type { MoviesService } from "./service.js";

async function withServer(app: express.Express) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

function makeApp(overrides: Partial<MoviesService> = {}) {
  const service: MoviesService = {
    nowPlaying: vi.fn(async () => ({ data: { page: 1, totalPages: 1, results: [] }, stale: false })),
    upcoming: vi.fn(async () => ({ data: { page: 1, totalPages: 1, results: [] }, stale: false })),
    search: vi.fn(async () => ({ data: { page: 1, totalPages: 1, results: [] }, stale: false })),
    movie: vi.fn(async () => ({
      data: {
        id: 1, title: "t", overview: "", releaseDate: null, rating: 0, posterUrl: null, backdropUrl: null,
        genres: [], runtimeMinutes: null, tagline: "", cast: [],
      },
      stale: false,
    })),
    ...overrides,
  };
  const app = express();
  app.use(createMoviesRouter(service));
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err as { status?: number; message?: string; code?: string; headers?: Record<string, string> };
    for (const [k, v] of Object.entries(e.headers ?? {})) res.setHeader(k, v);
    res.status(e.status ?? 500).json({ error: e.message ?? "error", code: e.code ?? "ERROR" });
  });
  return { app, service };
}

describe("movies routes", () => {
  it("returns 400 for bad page", async () => {
    const { app } = makeApp();
    const s = await withServer(app);
    try {
      const res = await fetch(`${s.url}/movies/now-playing?page=0`);
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("INVALID_REQUEST");
    } finally {
      await s.close();
    }
  });

  it("returns 400 for bad movie id", async () => {
    const { app } = makeApp();
    const s = await withServer(app);
    try {
      const res = await fetch(`${s.url}/movies/abc`);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe("INVALID_REQUEST");
    } finally {
      await s.close();
    }
  });

  it("maps not found", async () => {
    const { app } = makeApp({ movie: vi.fn(async () => { throw new TmdbNotFoundError(); }) });
    const s = await withServer(app);
    try {
      const res = await fetch(`${s.url}/movies/999999999`);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { code: string }).code).toBe("MOVIE_NOT_FOUND");
    } finally {
      await s.close();
    }
  });

  it("maps TMDB unavailable with Retry-After", async () => {
    const { app } = makeApp({ nowPlaying: vi.fn(async () => { throw new TmdbUnavailableError(); }) });
    const s = await withServer(app);
    try {
      const res = await fetch(`${s.url}/movies/now-playing`);
      expect(res.status).toBe(503);
      expect(((await res.json()) as { code: string }).code).toBe("TMDB_UNAVAILABLE");
      expect(res.headers.get("retry-after")).toBe("30");
    } finally {
      await s.close();
    }
  });
});
