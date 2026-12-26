import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BOOT_TIMEOUT_MS, startBootGuard } from "./bootRestore";
import { useSessionStore } from "./session";

const user = { id: "user-1", email: "viewer@example.com", role: "customer" as const };

function resetStore(): void {
  useSessionStore.setState({
    status: "loading",
    user: null,
    accessToken: null,
    hasOnboarded: false,
    hydrated: false,
  });
}

describe("boot guard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps a slow stored-session restore running after the timeout and signs the user in when it finishes", async () => {
    let completeRestore!: () => void;
    const restore = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          completeRestore = () => {
            useSessionStore.getState().setSignedIn(user, "fresh-access-token");
            resolve();
          };
        }),
    );
    const onTimedOut = vi.fn();
    const onError = vi.fn();

    const stop = startBootGuard({
      store: useSessionStore,
      restore,
      onTimedOut,
      onError,
    });

    expect(restore).toHaveBeenCalledTimes(1);
    expect(onTimedOut).not.toHaveBeenCalled();

    vi.advanceTimersByTime(BOOT_TIMEOUT_MS);
    expect(onTimedOut).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().hydrated).toBe(true);
    expect(useSessionStore.getState().status).toBe("guest");
    expect(onError).not.toHaveBeenCalled();

    completeRestore();
    await Promise.resolve();
    await Promise.resolve();

    expect(useSessionStore.getState().status).toBe("signedIn");
    expect(useSessionStore.getState().user).toEqual(user);
    expect(useSessionStore.getState().accessToken).toBe("fresh-access-token");
    expect(useSessionStore.getState().hydrated).toBe(true);
    expect(onError).not.toHaveBeenCalled();

    stop();
  });

  it("shows the boot error state when restore fails", async () => {
    const onTimedOut = vi.fn();
    const onError = vi.fn();
    const stop = startBootGuard({
      store: useSessionStore,
      restore: async () => {
        throw new Error("boot failed");
      },
      onTimedOut,
      onError,
    });

    await Promise.resolve();
    await Promise.resolve();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().status).toBe("guest");
    expect(useSessionStore.getState().hydrated).toBe(true);

    vi.advanceTimersByTime(BOOT_TIMEOUT_MS);
    expect(onTimedOut).not.toHaveBeenCalled();

    stop();
  });

  it("cancels the timeout when stopped before it fires", () => {
    const onTimedOut = vi.fn();
    const stop = startBootGuard({
      store: useSessionStore,
      restore: () => new Promise<void>(() => {}),
      onTimedOut,
      onError: vi.fn(),
    });

    stop();
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS);
    expect(onTimedOut).not.toHaveBeenCalled();
  });
});
