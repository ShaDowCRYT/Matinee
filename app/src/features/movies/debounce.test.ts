import { afterEach, describe, expect, it, vi } from "vitest";

import { createDebouncer } from "./debounce";

describe("createDebouncer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("emits only the latest value after the delay", () => {
    vi.useFakeTimers();
    const emitted: string[] = [];
    const debouncer = createDebouncer<string>(300, (v) => emitted.push(v));

    debouncer.schedule("n");
    vi.advanceTimersByTime(100);
    debouncer.schedule("ni");
    vi.advanceTimersByTime(200);
    expect(emitted).toEqual([]);

    debouncer.schedule("night");
    vi.advanceTimersByTime(299);
    expect(emitted).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(emitted).toEqual(["night"]);
  });

  it("cancels pending emissions", () => {
    vi.useFakeTimers();
    const emitted: string[] = [];
    const debouncer = createDebouncer<string>(300, (v) => emitted.push(v));

    debouncer.schedule("night");
    debouncer.cancel();
    vi.advanceTimersByTime(500);
    expect(emitted).toEqual([]);
  });
});
