import type { RedisLike } from "../../middleware/rateLimit.js";

export type HoldResult =
  | { status: "OK"; expiresAt: Date }
  | { status: "ALREADY_YOURS"; expiresAt: Date }
  | { status: "TAKEN" }
  | { status: "HOLD_LIMIT" };

export type ReleaseResult = "RELEASED" | "NOT_OWNER";
export type RefreshResult = "REFRESHED" | "NOT_OWNER";

export interface HoldStoreRedis extends RedisLike {
  mget(keys: string[]): Promise<(string | null)[]>;
  pttl(key: string): Promise<number>;
  keys(pattern: string): Promise<string[]>;
}

export interface HoldStoreOptions {
  redis: HoldStoreRedis;
  ttlSeconds: number;
  maxSeatsPerShowtime: number;
  now?: () => number;
}

const HOLD_SCRIPT = `
local holdKey = KEYS[1]
local userSetKey = KEYS[2]
local userId = ARGV[1]
local seatId = ARGV[2]
local ttl = tonumber(ARGV[3])
local maxSeats = tonumber(ARGV[4])
local showtimeId = ARGV[5]

local members = redis.call("SMEMBERS", userSetKey)
for i = 1, #members do
  local memberKey = "hold:" .. showtimeId .. ":" .. members[i]
  if redis.call("EXISTS", memberKey) == 0 then
    redis.call("SREM", userSetKey, members[i])
  end
end

local current = redis.call("GET", holdKey)
if current == userId then
  local remaining = redis.call("TTL", holdKey)
  if remaining < 0 then
    remaining = ttl
  end
  return { "ALREADY_YOURS", tostring(remaining) }
end

local count = redis.call("SCARD", userSetKey)
if count >= maxSeats then
  return { "HOLD_LIMIT" }
end

local setResult = redis.call("SET", holdKey, userId, "NX", "EX", ttl)
if not setResult then
  return { "TAKEN" }
end

redis.call("SADD", userSetKey, seatId)
redis.call("EXPIRE", userSetKey, ttl)

return { "OK", tostring(ttl) }
`;

const RELEASE_SCRIPT = `
local holdKey = KEYS[1]
local userSetKey = KEYS[2]
local userId = ARGV[1]
local seatId = ARGV[2]

local current = redis.call("GET", holdKey)
if current ~= userId then
  return "NOT_OWNER"
end

redis.call("DEL", holdKey)
redis.call("SREM", userSetKey, seatId)
return "RELEASED"
`;

const DELETE_SHOWTIME_HOLDS_SCRIPT = `
local deleted = 0
for i = 1, #KEYS do
  local owner = redis.call("GET", KEYS[i])
  if owner then
    redis.call("DEL", KEYS[i])
    redis.call("SREM", "holds:user:" .. owner .. ":" .. ARGV[1], ARGV[i + 1])
    deleted = deleted + 1
  end
end
return deleted
`;

const REFRESH_SCRIPT = `
local userId = ARGV[1]
local ttl = tonumber(ARGV[2])
local userSetKey = KEYS[1]
local count = tonumber(ARGV[3])

for i = 1, count do
  if redis.call("GET", KEYS[i + 1]) ~= userId then
    return "NOT_OWNER"
  end
end

for i = 1, count do
  redis.call("EXPIRE", KEYS[i + 1], ttl)
  redis.call("SADD", userSetKey, ARGV[i + 3])
end
redis.call("EXPIRE", userSetKey, ttl)
return "REFRESHED"
`;

function holdKey(showtimeId: string, seatId: string): string {
  return `hold:${showtimeId}:${seatId}`;
}

function userSetKey(userId: string, showtimeId: string): string {
  return `holds:user:${userId}:${showtimeId}`;
}

function parseHoldResult(raw: unknown, now: () => number): HoldResult {
  const value = Array.isArray(raw) ? raw : [raw];
  const status = String(value[0]);

  if (status === "ALREADY_YOURS" || status === "OK") {
    const ttlSeconds = Number(value[1]);
    const safeTtl = Number.isFinite(ttlSeconds) && ttlSeconds >= 0 ? ttlSeconds : 0;
    return { status, expiresAt: new Date(now() + safeTtl * 1000) };
  }

  if (status === "HOLD_LIMIT") {
    return { status: "HOLD_LIMIT" };
  }

  return { status: "TAKEN" };
}

export function createHoldStore(options: HoldStoreOptions) {
  const { redis, ttlSeconds, maxSeatsPerShowtime } = options;
  const now = options.now ?? (() => Date.now());

  return {
    async hold(showtimeId: string, seatId: string, userId: string): Promise<HoldResult> {
      const result = await redis.eval(
        HOLD_SCRIPT,
        [holdKey(showtimeId, seatId), userSetKey(userId, showtimeId)],
        [userId, seatId, ttlSeconds, maxSeatsPerShowtime, showtimeId],
      );
      return parseHoldResult(result, now);
    },

    async release(showtimeId: string, seatId: string, userId: string): Promise<ReleaseResult> {
      const result = await redis.eval(
        RELEASE_SCRIPT,
        [holdKey(showtimeId, seatId), userSetKey(userId, showtimeId)],
        [userId, seatId],
      );
      return result === "RELEASED" ? "RELEASED" : "NOT_OWNER";
    },

    async refresh(
      showtimeId: string,
      seatIds: readonly string[],
      userId: string,
    ): Promise<RefreshResult> {
      if (seatIds.length === 0) {
        return "NOT_OWNER";
      }

      const keys = [
        userSetKey(userId, showtimeId),
        ...seatIds.map((seatId) => holdKey(showtimeId, seatId)),
      ];
      const result = await redis.eval(REFRESH_SCRIPT, keys, [
        userId,
        ttlSeconds,
        seatIds.length,
        ...seatIds,
      ]);
      return result === "REFRESHED" ? "REFRESHED" : "NOT_OWNER";
    },

    async readHoldUserIds(
      showtimeId: string,
      seatIds: readonly string[],
    ): Promise<Map<string, string>> {
      if (seatIds.length === 0) {
        return new Map();
      }

      const keys = seatIds.map((seatId) => holdKey(showtimeId, seatId));
      const values = await redis.mget(keys);
      const owners = new Map<string, string>();

      for (let index = 0; index < seatIds.length; index += 1) {
        const owner = values[index];
        const seatId = seatIds[index];
        if (typeof owner === "string" && seatId !== undefined) {
          owners.set(seatId, owner);
        }
      }

      return owners;
    },

    async deleteShowtimeHolds(showtimeId: string): Promise<number> {
      const holdKeys = await redis.keys(`hold:${showtimeId}:*`);
      if (holdKeys.length === 0) {
        return 0;
      }
      const seatIds = holdKeys.map((key) => key.slice(`hold:${showtimeId}:`.length));
      const result = await redis.eval(DELETE_SHOWTIME_HOLDS_SCRIPT, holdKeys, [showtimeId, ...seatIds]);
      return Number(result);
    },

    async readHoldTtls(
      showtimeId: string,
      seatIds: readonly string[],
    ): Promise<Map<string, number>> {
      const ttls = new Map<string, number>();
      for (const seatId of seatIds) {
        const ttl = await redis.pttl(holdKey(showtimeId, seatId));
        if (ttl > 0) {
          ttls.set(seatId, ttl);
        }
      }
      return ttls;
    },

    holdKey,
    userSetKey,
  };
}

export type HoldStore = ReturnType<typeof createHoldStore>;
