import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CONFIRMING_INTERVAL_MS,
  CONFIRMING_TIMEOUT_MS,
  createConfirmingPoller,
} from "./confirmingPoller";

describe("confirming poll controller", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps polling pending orders and stops on a final status", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    let calls = 0;
    const onOrder = vi.fn();
    const onFinal = vi.fn();
    const onTimeout = vi.fn();
    const onError = vi.fn();
    const poller = createConfirmingPoller({
      fetchOrder: async () => {
        calls += 1;
        return { status: calls === 1 ? "pending_payment" : "paid" };
      },
      onOrder,
      onFinal,
      onTimeout,
      onError,
      now: () => Date.now(),
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(onOrder).toHaveBeenCalledWith({ status: "pending_payment" });
    expect(onFinal).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CONFIRMING_INTERVAL_MS);
    expect(calls).toBe(2);
    expect(onFinal).toHaveBeenCalledWith({ status: "paid" });
    expect(poller.isActive()).toBe(false);

    await vi.advanceTimersByTimeAsync(CONFIRMING_INTERVAL_MS * 4);
    expect(calls).toBe(2);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("stops at 60 s when the order stays pending", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    const fetchOrder = vi.fn(async () => ({ status: "pending_payment" as const }));
    const onFinal = vi.fn();
    const onTimeout = vi.fn();
    const poller = createConfirmingPoller({
      fetchOrder,
      onOrder: vi.fn(),
      onFinal,
      onTimeout,
      onError: vi.fn(),
      now: () => Date.now(),
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(CONFIRMING_TIMEOUT_MS);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(onFinal).not.toHaveBeenCalled();
    expect(poller.isActive()).toBe(false);
    const callsAtTimeout = fetchOrder.mock.calls.length;

    await vi.advanceTimersByTimeAsync(CONFIRMING_INTERVAL_MS * 5);
    expect(fetchOrder.mock.calls.length).toBe(callsAtTimeout);
  });

  it("survives one failed poll and still reaches the final status", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    let calls = 0;
    const onError = vi.fn();
    const onFinal = vi.fn();
    const poller = createConfirmingPoller({
      fetchOrder: async () => {
        calls += 1;
        if (calls === 1) throw new Error("temporary network failure");
        return { status: "failed" };
      },
      onOrder: vi.fn(),
      onFinal,
      onTimeout: vi.fn(),
      onError,
      now: () => Date.now(),
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CONFIRMING_INTERVAL_MS);
    expect(calls).toBe(2);
    expect(onFinal).toHaveBeenCalledWith({ status: "failed" });
    expect(onError).not.toHaveBeenCalled();
  });

  it("stops with an error after two consecutive failed polls", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    const failure = new Error("offline");
    const onError = vi.fn();
    const poller = createConfirmingPoller({
      fetchOrder: async () => {
        throw failure;
      },
      onOrder: vi.fn(),
      onFinal: vi.fn(),
      onTimeout: vi.fn(),
      onError,
      now: () => Date.now(),
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(CONFIRMING_INTERVAL_MS);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(poller.isActive()).toBe(false);
  });
});
