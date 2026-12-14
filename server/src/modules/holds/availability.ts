import { readCacheJson, writeCacheJson, type CacheStore } from "../../lib/cache.js";
import type { HoldStore } from "./store.js";
import type { HoldsRepository } from "./types.js";

const SOLD_CACHE_TTL_SECONDS = 2;
const LAYOUT_CACHE_TTL_SECONDS = 24 * 60 * 60;
export const AVAILABILITY_POLL_AFTER_MS = 3000;

export function soldSeatsCacheKey(showtimeId: string): string {
  return `seatmap:sold:${showtimeId}`;
}

export function layoutSeatIdsCacheKey(screenId: string): string {
  return `seatmap:layout:${screenId}`;
}

export async function invalidateSoldSeatsCache(
  cacheStore: CacheStore,
  showtimeId: string,
): Promise<void> {
  await cacheStore.del(soldSeatsCacheKey(showtimeId));
}

export interface AvailabilityOptions {
  repository: HoldsRepository;
  store: HoldStore;
  cacheStore?: CacheStore;
  now?: () => Date;
}

export interface AvailabilityResult {
  showtimeId: string;
  soldSeatIds: string[];
  heldSeatIds: string[];
  myHolds: Array<{ seatId: string; expiresAt: string }>;
  pollAfterMs: number;
  serverTime: string;
}

export function createAvailabilityService(options: AvailabilityOptions) {
  const { repository, store, cacheStore } = options;
  const now = options.now ?? (() => new Date());

  async function listSoldSeatIds(showtimeId: string): Promise<string[]> {
    const key = soldSeatsCacheKey(showtimeId);
    if (cacheStore) {
      const cached = await readCacheJson<string[]>(cacheStore, key);
      if (cached) {
        return cached;
      }
    }

    const soldSeatIds = await repository.listSoldSeatIds(showtimeId);
    if (cacheStore) {
      await writeCacheJson(cacheStore, key, soldSeatIds, SOLD_CACHE_TTL_SECONDS);
    }
    return soldSeatIds;
  }

  async function listSeatIds(screenId: string): Promise<string[]> {
    const key = layoutSeatIdsCacheKey(screenId);
    if (cacheStore) {
      const cached = await readCacheJson<string[]>(cacheStore, key);
      if (cached) {
        return cached;
      }
    }

    const layout = await repository.getScreenLayoutForShowtime(screenId);
    const seatIds = layout?.seatIds ?? [];
    if (cacheStore && layout) {
      await writeCacheJson(cacheStore, key, seatIds, LAYOUT_CACHE_TTL_SECONDS);
    }
    return seatIds;
  }

  return {
    async getAvailability(input: {
      showtimeId: string;
      seatIds: readonly string[];
      userId?: string;
    }): Promise<AvailabilityResult> {
      const soldSeatIds = await listSoldSeatIds(input.showtimeId);
      const soldSet = new Set(soldSeatIds);

      const owners = await store.readHoldUserIds(input.showtimeId, input.seatIds);
      const heldSeatIds: string[] = [];
      const mySeatIds: string[] = [];

      for (const [seatId, ownerUserId] of owners.entries()) {
        if (soldSet.has(seatId)) {
          continue;
        }
        if (input.userId && ownerUserId === input.userId) {
          mySeatIds.push(seatId);
        } else {
          heldSeatIds.push(seatId);
        }
      }

      const ttls = input.userId
        ? await store.readHoldTtls(input.showtimeId, mySeatIds)
        : new Map<string, number>();
      const serverNow = now();
      const myHolds = mySeatIds.map((seatId) => ({
        seatId,
        expiresAt: new Date(serverNow.getTime() + (ttls.get(seatId) ?? 0)).toISOString(),
      }));

      return {
        showtimeId: input.showtimeId,
        soldSeatIds,
        heldSeatIds,
        myHolds,
        pollAfterMs: AVAILABILITY_POLL_AFTER_MS,
        serverTime: serverNow.toISOString(),
      };
    },
    listSoldSeatIds,
    listSeatIds,
  };
}

export type AvailabilityService = ReturnType<typeof createAvailabilityService>;
