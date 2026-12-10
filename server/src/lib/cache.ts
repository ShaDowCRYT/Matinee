// Copied from rota: server/src/lib/cache.ts (9eb0544). Changes: reduced to a minimal fail-open Redis JSON cache helper for TMDB (no Rota domains).
import { getErrorMessage } from "./errors.js";
import { logger } from "./logger.js";

export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", seconds: number): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
}

export async function readCacheJson<T>(store: CacheStore, key: string): Promise<T | undefined> {
  try {
    const raw = await store.get(key);
    if (raw === null) return undefined;
    return JSON.parse(raw) as T;
  } catch (error) {
    logger.warn("cache operation failed; falling back to source", {
      operation: "get",
      key,
      error: getErrorMessage(error),
    });
    return undefined;
  }
}

export async function writeCacheJson(
  store: CacheStore,
  key: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  try {
    await store.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (error) {
    logger.warn("cache operation failed; falling back to source", {
      operation: "set",
      key,
      error: getErrorMessage(error),
    });
  }
}

export async function deleteCacheKey(store: CacheStore, key: string): Promise<void> {
  try {
    await store.del(key);
  } catch (error) {
    logger.warn("cache operation failed; falling back to source", {
      operation: "del",
      key,
      error: getErrorMessage(error),
    });
  }
}
