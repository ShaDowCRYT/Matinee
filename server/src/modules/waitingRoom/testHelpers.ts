import { createWaitingRoomStore } from "./store.js";
import type { WaitingRoomStoreRedis } from "./storeRedis.js";

interface FakeMember {
  member: string;
  score: number;
}

class FakeZSet {
  readonly members = new Map<string, number>();

  zadd(member: string, score: number): void {
    this.members.set(member, score);
  }

  zscore(member: string): string | null {
    const score = this.members.get(member);
    return score === undefined ? null : String(score);
  }

  zrem(member: string): void {
    this.members.delete(member);
  }

  zrank(member: string): number | null {
    const sorted = this.sorted();
    const index = sorted.findIndex((entry) => entry.member === member);
    return index === -1 ? null : index;
  }

  zrange(start: number, end: number): string[] {
    const sorted = this.sorted().map((entry) => entry.member);
    const realEnd = end < 0 ? sorted.length + end : end;
    return sorted.slice(start, realEnd + 1);
  }

  zcard(): number {
    return this.members.size;
  }

  zremrangebyscore(max: number): void {
    for (const [member, score] of this.members.entries()) {
      if (score <= max) {
        this.members.delete(member);
      }
    }
  }

  sorted(): FakeMember[] {
    return [...this.members.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
  }
}

export class FakeWaitingRoomRedis implements WaitingRoomStoreRedis {
  readonly zsets = new Map<string, FakeZSet>();
  readonly strings = new Map<string, string>();
  readonly expiries = new Map<string, number>();
  fail = false;
  evalCalls = 0;

  private zset(key: string): FakeZSet {
    let zset = this.zsets.get(key);
    if (!zset) {
      zset = new FakeZSet();
      this.zsets.set(key, zset);
    }
    return zset;
  }

  async incr(key: string): Promise<number> {
    if (this.fail) throw new Error("redis down");
    const current = Number(this.strings.get(key) ?? "0");
    const next = current + 1;
    this.strings.set(key, String(next));
    return next;
  }

  async expire(key: string, seconds: number): Promise<number> {
    if (this.fail) throw new Error("redis down");
    if (!this.strings.has(key)) return 0;
    this.expiries.set(key, seconds);
    return 1;
  }

  async zscore(key: string, member: string): Promise<string | null> {
    if (this.fail) throw new Error("redis down");
    return this.zset(key).zscore(member);
  }

  async eval(script: string, keys: readonly string[], args: readonly (string | number)[]): Promise<unknown> {
    if (this.fail) throw new Error("redis down");
    this.evalCalls += 1;

    if (script.includes("local newScore = now + admissionMs")) {
      const [activeKey] = keys;
      const [userId, nowMs, admissionMs, keyTtlSeconds] = args;
      const score = this.zset(activeKey ?? "").zscore(String(userId));
      if (score === null) return 0;
      const scoreNum = Number(score);
      if (scoreNum <= Number(nowMs)) {
        this.zset(activeKey ?? "").zrem(String(userId));
        return 0;
      }
      const newScore = Number(nowMs) + Number(admissionMs);
      if (newScore > scoreNum) this.zset(activeKey ?? "").zadd(String(userId), newScore);
      this.expiries.set(activeKey ?? "", Number(keyTtlSeconds));
      return 1;
    }

    if (!script.includes("local mode = ARGV[7]")) {
      const [activeKey, queueKey] = keys;
      const [userId] = args;
      this.zset(activeKey ?? "").zrem(String(userId));
      this.zset(queueKey ?? "").zrem(String(userId));
      return 1;
    }

    const [activeKey, queueKey, lastKey] = keys;
    const [userId, nowMs, activeLimit, admitPerSecond, admissionMs, keyTtlSeconds, mode] = args as [
      string, number, number, number, number, number, string,
    ];
    const active = this.zset(activeKey ?? "");
    const queue = this.zset(queueKey ?? "");
    active.zremrangebyscore(Number(nowMs));

    let activeCount = active.zcard();
    const lastRaw = this.strings.get(lastKey ?? "");
    const last = lastRaw === undefined ? undefined : Number(lastRaw);
    let freeSlots = Math.max(0, Number(activeLimit) - activeCount);
    let allowance = freeSlots;
    if (last !== undefined && Number.isFinite(last)) {
      allowance = Math.floor(((Number(nowMs) - last) * Number(admitPerSecond)) / 1000);
      if (allowance < 0) allowance = 0;
    }
    const toAdmit = Math.min(freeSlots, allowance, queue.zcard());
    if (toAdmit > 0) {
      const promoted = queue.zrange(0, toAdmit - 1);
      for (const member of promoted) {
        queue.zrem(member);
        active.zadd(member, Number(nowMs) + Number(admissionMs));
      }
      this.strings.set(lastKey ?? "", String(nowMs));
      activeCount = active.zcard();
      freeSlots = Math.max(0, Number(activeLimit) - activeCount);
    }

    if (mode === "enter") {
      const activeScore = active.zscore(String(userId));
      const queueScore = queue.zscore(String(userId));
      if (activeScore === null && queueScore === null) {
        const queueCount = queue.zcard();
        if (queueCount === 0 && freeSlots > 0) {
          active.zadd(String(userId), Number(nowMs) + Number(admissionMs));
          this.strings.set(lastKey ?? "", String(nowMs));
        } else {
          queue.zadd(String(userId), Number(nowMs));
        }
      }
    }

    this.expiries.set(activeKey ?? "", Number(keyTtlSeconds));
    this.expiries.set(queueKey ?? "", Number(keyTtlSeconds));
    this.expiries.set(lastKey ?? "", Number(keyTtlSeconds));

    const finalActive = active.zscore(String(userId));
    if (finalActive !== null && Number(finalActive) > Number(nowMs)) {
      return ["admitted", finalActive];
    }
    const rank = queue.zrank(String(userId));
    if (rank !== null) {
      return ["queued", String(rank + 1)];
    }
    return ["none"];
  }
}

export function makeStore(
  redis: FakeWaitingRoomRedis,
  nowValue = 1_000_000,
  overrides: Partial<{ activeLimit: number; admitPerSecond: number; admissionSeconds: number }> = {},
  clock?: { nowMs: number },
) {
  const state = clock ?? { nowMs: nowValue };
  const store = createWaitingRoomStore({
    redis,
    activeLimit: overrides.activeLimit ?? 2,
    admitPerSecond: overrides.admitPerSecond ?? 1,
    admissionSeconds: overrides.admissionSeconds ?? 600,
    now: () => state.nowMs,
  });
  return {
    store,
    clock: state,
    setNow(value: number) { state.nowMs = value; },
    tick(ms: number) { state.nowMs += ms; },
  };
}


