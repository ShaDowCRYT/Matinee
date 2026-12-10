import "dotenv/config";
import { Redis } from "ioredis";

import { env } from "../src/config/env.js";
import { createTmdbClient, createTmdbService } from "../src/providers/tmdb/index.js";
import { readCacheJson } from "../src/lib/cache.js";

async function main() {
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  const cacheStore = {
    get: (key: string) => redis.get(key),
    set: (key: string, value: string, mode: "EX", seconds: number) => redis.set(key, value, mode, seconds),
    del: (...keys: string[]) => redis.del(...keys),
  };

  const service = createTmdbService({
    client: createTmdbClient({
      baseUrl: env.TMDB_BASE_URL,
      token: env.TMDB_API_READ_TOKEN ?? "",
    }),
    cacheStore,
    imageBaseUrl: env.TMDB_IMAGE_BASE_URL,
    region: env.TMDB_REGION,
    language: env.TMDB_LANGUAGE,
  });

  const now = async () => {
    const t0 = Date.now();
    const res = await service.nowPlaying(1);
    return { ms: Date.now() - t0, res };
  };

  console.log("a) now playing");
  const a = await now();
  console.log(`   results=${a.res.data.results.length} stale=${a.res.stale}`);
  console.log(`   first3=${a.res.data.results.slice(0, 3).map((m) => m.title).join(" | ")}`);
  console.log(`   region_check=${a.res.data.results.length >= 10 ? ">=10 (ok)" : `<10 (consider changing region; got ${a.res.data.results.length})`}`);

  console.log("b) same call again (cache)");
  const b = await now();
  console.log(`   results=${b.res.data.results.length} stale=${b.res.stale} ms=${b.ms} (first call ms=${a.ms})`);

  console.log("c) TTLs");
  const freshTtl = await redis.ttl(`tmdb:v1:fresh:now-playing:${env.TMDB_REGION}:${env.TMDB_LANGUAGE}:1`);
  const staleTtl = await redis.ttl(`tmdb:v1:stale:now-playing:${env.TMDB_REGION}:${env.TMDB_LANGUAGE}:1`);
  console.log(`   fresh_ttl_seconds=${freshTtl}`);
  console.log(`   stale_ttl_seconds=${staleTtl}`);

  console.log("d) movie details for first film");
  const firstId = a.res.data.results[0]?.id;
  if (!firstId) throw new Error("No movie id from now playing");
  const detail = await service.movie(firstId);
  console.log(`   title=${detail.data.title}`);
  console.log(`   runtimeMinutes=${detail.data.runtimeMinutes}`);
  console.log(`   top3Cast=${detail.data.cast.slice(0, 3).map((c) => `${c.name} as ${c.character}`).join(" | ")}`);
  console.log(`   posterUrl=${detail.data.posterUrl}`);

  console.log("e) search \"the\"");
  const search = await service.search("the", 1);
  console.log(`   resultCount=${search.data.results.length} totalPages=${search.data.totalPages} stale=${search.stale}`);

  console.log("f) TMDB down -> stale fallback");
  await redis.del(`tmdb:v1:fresh:now-playing:${env.TMDB_REGION}:${env.TMDB_LANGUAGE}:1`);
  const downService = createTmdbService({
    client: createTmdbClient({
      baseUrl: "http://127.0.0.1:9/3",
      token: env.TMDB_API_READ_TOKEN ?? "",
      timeoutMs: 500,
      maxAttempts: 1,
    }),
    cacheStore,
    imageBaseUrl: env.TMDB_IMAGE_BASE_URL,
    region: env.TMDB_REGION,
    language: env.TMDB_LANGUAGE,
  });
  const f = await downService.nowPlaying(1);
  console.log(`   stale=${f.stale} results=${f.data.results.length} first=${f.data.results[0]?.title ?? ""}`);

  console.log("g) unknown id 999999999 -> 404");
  try {
    await service.movie(999999999);
    console.log("   ERROR: expected not found");
  } catch (error) {
    const name = error instanceof Error ? error.name : String(error);
    console.log(`   error=${name}`);
  }

  await redis.quit();
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`tmdb:check failed: ${message}`);
  process.exit(1);
});
