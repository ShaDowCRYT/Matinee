import type { WaitingRoomStoreRedis } from "./storeRedis.js";
import type { WaitingRoomStoreResult } from "./types.js";

export interface WaitingRoomStoreOptions {
  redis: WaitingRoomStoreRedis;
  activeLimit: number;
  admitPerSecond: number;
  admissionSeconds: number;
  now?: () => number;
}

const POLL_AFTER_SECONDS = 3;
const KEY_TTL_BUFFER_SECONDS = 3600;

const SCRIPT = `
local activeKey = KEYS[1]
local queueKey = KEYS[2]
local lastKey = KEYS[3]
local userId = ARGV[1]
local now = tonumber(ARGV[2])
local activeLimit = tonumber(ARGV[3])
local admitPerSecond = tonumber(ARGV[4])
local admissionMs = tonumber(ARGV[5])
local keyTtlSeconds = tonumber(ARGV[6])
local mode = ARGV[7]

redis.call('ZREMRANGEBYSCORE', activeKey, '-inf', now)

local activeCount = redis.call('ZCARD', activeKey)
local last = tonumber(redis.call('GET', lastKey))
local freeSlots = activeLimit - activeCount
if freeSlots < 0 then freeSlots = 0 end

local allowance = freeSlots
if last then
  allowance = math.floor(((now - last) * admitPerSecond) / 1000)
  if allowance < 0 then allowance = 0 end
end

local toAdmit = freeSlots
if allowance < toAdmit then toAdmit = allowance end
local queueCount = redis.call('ZCARD', queueKey)
if toAdmit > queueCount then toAdmit = queueCount end

if toAdmit > 0 then
  local promoted = redis.call('ZRANGE', queueKey, 0, toAdmit - 1)
  for i = 1, #promoted do
    redis.call('ZREM', queueKey, promoted[i])
    redis.call('ZADD', activeKey, now + admissionMs, promoted[i])
  end
  redis.call('SET', lastKey, tostring(now))
  activeCount = redis.call('ZCARD', activeKey)
  freeSlots = activeLimit - activeCount
  if freeSlots < 0 then freeSlots = 0 end
end

if mode == 'enter' then
  local activeScore = redis.call('ZSCORE', activeKey, userId)
  local queueScore = redis.call('ZSCORE', queueKey, userId)
  if not activeScore and not queueScore then
    queueCount = redis.call('ZCARD', queueKey)
    if queueCount == 0 and freeSlots > 0 then
      redis.call('ZADD', activeKey, now + admissionMs, userId)
      redis.call('SET', lastKey, tostring(now))
      activeScore = tostring(now + admissionMs)
    else
      redis.call('ZADD', queueKey, now, userId)
      queueScore = tostring(now)
    end
  end
end

redis.call('EXPIRE', activeKey, keyTtlSeconds)
redis.call('EXPIRE', queueKey, keyTtlSeconds)
redis.call('EXPIRE', lastKey, keyTtlSeconds)

local finalActiveScore = redis.call('ZSCORE', activeKey, userId)
if finalActiveScore then
  local scoreNum = tonumber(finalActiveScore)
  if scoreNum and scoreNum > now then
    return { 'admitted', tostring(scoreNum) }
  end
end

local rank = redis.call('ZRANK', queueKey, userId)
if rank then
  return { 'queued', tostring(rank + 1) }
end

return { 'none' }
`;

const LEAVE_SCRIPT = `
redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
return 1
`;

const REFRESH_SCRIPT = `
local activeKey = KEYS[1]
local userId = ARGV[1]
local now = tonumber(ARGV[2])
local admissionMs = tonumber(ARGV[3])
local keyTtlSeconds = tonumber(ARGV[4])

local score = redis.call('ZSCORE', activeKey, userId)
if not score then
  return 0
end
if tonumber(score) <= now then
  redis.call('ZREM', activeKey, userId)
  return 0
end

local newScore = now + admissionMs
if newScore > tonumber(score) then
  redis.call('ZADD', activeKey, newScore, userId)
end
redis.call('EXPIRE', activeKey, keyTtlSeconds)
return 1
`;

function activeKey(showtimeId: string): string {
  return `wr:active:${showtimeId}`;
}

function queueKey(showtimeId: string): string {
  return `wr:queue:${showtimeId}`;
}

function lastKey(showtimeId: string): string {
  return `wr:admit:last:${showtimeId}`;
}

function parseResult(raw: unknown): WaitingRoomStoreResult {
  const value = Array.isArray(raw) ? raw : [raw];
  const status = String(value[0]);
  if (status === "admitted") {
    return { status: "admitted", admittedUntilMs: Number(value[1]) };
  }
  if (status === "queued") {
    return { status: "queued", position: Math.max(1, Number(value[1])) };
  }
  return { status: "not_in_queue" };
}

export function createWaitingRoomStore(options: WaitingRoomStoreOptions) {
  const now = options.now ?? (() => Date.now());
  const keyTtlSeconds = options.admissionSeconds + KEY_TTL_BUFFER_SECONDS;
  const admissionMs = options.admissionSeconds * 1000;

  async function run(mode: "enter" | "status", showtimeId: string, userId: string): Promise<WaitingRoomStoreResult> {
    const result = await options.redis.eval(
      SCRIPT,
      [activeKey(showtimeId), queueKey(showtimeId), lastKey(showtimeId)],
      [userId, now(), options.activeLimit, options.admitPerSecond, admissionMs, keyTtlSeconds, mode],
    );
    return parseResult(result);
  }

  return {
    pollAfterSeconds: POLL_AFTER_SECONDS,
    async enter(showtimeId: string, userId: string): Promise<WaitingRoomStoreResult> {
      return run("enter", showtimeId, userId);
    },
    async status(showtimeId: string, userId: string): Promise<WaitingRoomStoreResult> {
      return run("status", showtimeId, userId);
    },
    async leave(showtimeId: string, userId: string): Promise<void> {
      await options.redis.eval(LEAVE_SCRIPT, [activeKey(showtimeId), queueKey(showtimeId)], [userId]);
    },
    async refreshAdmission(showtimeId: string, userId: string): Promise<void> {
      await options.redis.eval(
        REFRESH_SCRIPT,
        [activeKey(showtimeId)],
        [userId, now(), admissionMs, keyTtlSeconds],
      );
    },
    async isAdmitted(showtimeId: string, userId: string): Promise<boolean> {
      const score = await options.redis.zscore(activeKey(showtimeId), userId);
      if (score === null) {
        return false;
      }
      return Number(score) > now();
    },
  };
}

export type WaitingRoomStore = ReturnType<typeof createWaitingRoomStore>;


