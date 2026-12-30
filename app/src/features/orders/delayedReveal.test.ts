import { afterEach, describe, expect, it, vi } from "vitest";

import { createDelayedReveal, INCOMPLETE_PAYMENT_DELAY_MS } from "./delayedReveal";

describe("delayed reveal for the incomplete payment action", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reveals the action at 15 s and not before", () => {
    vi.useFakeTimers();
    const onReveal = vi.fn();
    const reveal = createDelayedReveal({ onReveal });

    expect(INCOMPLETE_PAYMENT_DELAY_MS).toBe(15000);
    reveal.start();
    vi.advanceTimersByTime(14999);
    expect(onReveal).not.toHaveBeenCalled();
    expect(reveal.isRevealed()).toBe(false);

    vi.advanceTimersByTime(1);
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(reveal.isRevealed()).toBe(true);
  });

  it("does not reveal when stopped before 15 s", () => {
    vi.useFakeTimers();
    const onReveal = vi.fn();
    const reveal = createDelayedReveal({ onReveal });
    reveal.start();
    vi.advanceTimersByTime(14999);
    reveal.stop();
    vi.advanceTimersByTime(5000);
    expect(onReveal).not.toHaveBeenCalled();
    expect(reveal.isRevealed()).toBe(false);
  });
});
