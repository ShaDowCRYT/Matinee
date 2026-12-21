import { describe, expect, it } from "vitest";

import { FakeWaitingRoomRedis, makeStore } from "./testHelpers.js";
import { createRedisAdmissionChecker } from "./admission.js";
import { HttpError } from "../../lib/errors.js";

const SHOWTIME_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "55555555-5555-4555-8555-555555555555";

describe("waiting room store", () => {
  it("admits the first submitter immediately when slots are free and queue is empty", async () => {
    const { store } = makeStore(new FakeWaitingRoomRedis());
    const result = await store.enter(SHOWTIME_ID, USER_ID);
    expect(result).toEqual({ status: "admitted", admittedUntilMs: 1_600_000 });
  });

  it("queues users once admission slots are full", async () => {
    const { store } = makeStore(new FakeWaitingRoomRedis());
    await store.enter(SHOWTIME_ID, "user-1");
    await store.enter(SHOWTIME_ID, "user-2");
    const result = await store.enter(SHOWTIME_ID, "user-3");
    expect(result).toEqual({ status: "queued", position: 1 });
  });

  it("keeps a user's place when enter is repeated", async () => {
    const redis = new FakeWaitingRoomRedis();
    const { store } = makeStore(redis);
    await store.enter(SHOWTIME_ID, "user-1");
    await store.enter(SHOWTIME_ID, "user-2");
    await store.enter(SHOWTIME_ID, USER_ID);
    const first = await store.status(SHOWTIME_ID, USER_ID);
    await store.enter(SHOWTIME_ID, USER_ID);
    const second = await store.status(SHOWTIME_ID, USER_ID);
    expect(first).toEqual(second);
    expect(redis.evalCalls).toBe(6);
  });

  it("admits the queue front when a slot frees and the rate allows it", async () => {
    const env = makeStore(new FakeWaitingRoomRedis());
    await env.store.enter(SHOWTIME_ID, "user-1");
    await env.store.enter(SHOWTIME_ID, "user-2");
    await env.store.enter(SHOWTIME_ID, USER_ID);
    expect(await env.store.status(SHOWTIME_ID, USER_ID)).toEqual({ status: "queued", position: 1 });

    env.tick(600_000);
    const result = await env.store.status(SHOWTIME_ID, USER_ID);
    expect(result).toEqual({ status: "admitted", admittedUntilMs: 2_200_000 });
  });

  it("admits exactly one queued user per second in join order with a fake clock", async () => {
    const redis = new FakeWaitingRoomRedis();
    const clock = { nowMs: 1_000_000 };
    const queueing = makeStore(redis, 1_000_000, { activeLimit: 1, admitPerSecond: 1 }, clock);
    await queueing.store.enter(SHOWTIME_ID, "user-1");
    queueing.tick(1);
    await queueing.store.enter(SHOWTIME_ID, "user-2");
    queueing.tick(1);
    await queueing.store.enter(SHOWTIME_ID, "user-3");
    queueing.tick(1);
    await queueing.store.enter(SHOWTIME_ID, USER_ID);
    expect(await queueing.store.status(SHOWTIME_ID, USER_ID)).toEqual({ status: "queued", position: 3 });

    const env = makeStore(redis, 1_000_000, { activeLimit: 10, admitPerSecond: 1 }, clock);
    expect(await env.store.status(SHOWTIME_ID, "user-2")).toEqual({ status: "queued", position: 1 });

    env.tick(1_000);
    expect(await env.store.status(SHOWTIME_ID, "user-2")).toEqual({ status: "admitted", admittedUntilMs: 1_601_003 });
    expect(await env.store.status(SHOWTIME_ID, "user-3")).toEqual({ status: "queued", position: 1 });

    env.tick(1_000);
    expect(await env.store.status(SHOWTIME_ID, "user-3")).toEqual({ status: "admitted", admittedUntilMs: 1_602_003 });
    expect(await env.store.status(SHOWTIME_ID, USER_ID)).toEqual({ status: "queued", position: 1 });

    env.tick(1_000);
    expect(await env.store.status(SHOWTIME_ID, USER_ID)).toEqual({ status: "admitted", admittedUntilMs: 1_603_003 });
  });

  it("uses one atomic command per enter and status", async () => {
    const redis = new FakeWaitingRoomRedis();
    const { store } = makeStore(redis);
    await store.enter(SHOWTIME_ID, USER_ID);
    await store.status(SHOWTIME_ID, USER_ID);
    expect(redis.evalCalls).toBe(2);
  });

  it("sets TTL on waiting-room keys", async () => {
    const redis = new FakeWaitingRoomRedis();
    const { store } = makeStore(redis);
    await store.enter(SHOWTIME_ID, USER_ID);
    expect(redis.expiries.get(`wr:active:${SHOWTIME_ID}`)).toBe(4200);
    expect(redis.expiries.get(`wr:queue:${SHOWTIME_ID}`)).toBe(4200);
    expect(redis.expiries.get(`wr:admit:last:${SHOWTIME_ID}`)).toBe(4200);
  });

  it("leave removes user from active and queue", async () => {
    const { store } = makeStore(new FakeWaitingRoomRedis());
    await store.enter(SHOWTIME_ID, USER_ID);
    await store.leave(SHOWTIME_ID, USER_ID);
    expect(await store.status(SHOWTIME_ID, USER_ID)).toEqual({ status: "not_in_queue" });
  });
});

describe("redis admission checker", () => {
  it("checks active admission without creating one", async () => {
    const { store } = makeStore(new FakeWaitingRoomRedis());
    const checker = createRedisAdmissionChecker(store);
    expect((await checker.check(USER_ID, SHOWTIME_ID)).admitted).toBe(false);
    await store.refreshAdmission(SHOWTIME_ID, USER_ID);
    expect((await checker.check(USER_ID, SHOWTIME_ID)).admitted).toBe(false);
  });

  it("refresh only extends an existing owner admission", async () => {
    const env = makeStore(new FakeWaitingRoomRedis());
    await env.store.enter(SHOWTIME_ID, USER_ID);
    const checker = createRedisAdmissionChecker(env.store);
    env.tick(30_000);
    await checker.refresh?.(USER_ID, SHOWTIME_ID);
    expect((await checker.check(USER_ID, SHOWTIME_ID)).admitted).toBe(true);
    const status = await env.store.status(SHOWTIME_ID, USER_ID);
    expect(status.status).toBe("admitted");
    if (status.status === "admitted") {
      expect(status.admittedUntilMs).toBe(1_630_000);
    }
  });

  it("fails closed on Redis outage", async () => {
    const redis = new FakeWaitingRoomRedis();
    const { store } = makeStore(redis);
    const checker = createRedisAdmissionChecker(store);
    redis.fail = true;
    await expect(checker.check(USER_ID, SHOWTIME_ID)).rejects.toBeInstanceOf(HttpError);
    try {
      await checker.check(USER_ID, SHOWTIME_ID);
    } catch (error) {
      expect((error as HttpError).code).toBe("HOLDS_UNAVAILABLE");
    }
  });
});
