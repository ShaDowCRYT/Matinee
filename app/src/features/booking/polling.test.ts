import { describe, expect, it, vi } from "vitest";

import { createPollController } from "./polling";

describe("poll controller", () => {
  it("ticks on interval and stops on pause", () => {
    vi.useFakeTimers();
    const tick = vi.fn();
    const c = createPollController({
      tick,
      getIntervalMs: () => 3000,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id),
    });

    c.start();
    expect(tick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    expect(tick).toHaveBeenCalledTimes(2);

    c.pause();
    vi.advanceTimersByTime(9000);
    expect(tick).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("refetches immediately on resume then resumes interval", () => {
    vi.useFakeTimers();
    const tick = vi.fn();
    const c = createPollController({
      tick,
      getIntervalMs: () => 2000,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id),
    });

    c.start();
    vi.advanceTimersByTime(2000);
    expect(tick).toHaveBeenCalledTimes(1);
    c.pause();
    c.resume();
    expect(tick).toHaveBeenCalledTimes(2); // immediate refetch
    vi.advanceTimersByTime(2000);
    expect(tick).toHaveBeenCalledTimes(3);
    c.stop();
    vi.advanceTimersByTime(4000);
    expect(tick).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
