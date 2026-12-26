import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch, configureApiClient } from "../../api/client";
import { fakeResponse } from "../../test/fakes";
import { createMemorySecureStorage } from "../../lib/secureStorage";
import { configureSessionClient, createAuthActions } from "./actions";
import { BOOT_TIMEOUT_MS, startBootGuard } from "./bootRestore";
import { useSessionStore } from "./session";
import { createAuthStorage } from "./storage";

vi.mock("../../api/client", () => ({
  apiFetch: vi.fn(),
  configureApiClient: vi.fn(),
}));

const user = { id: "user-1", email: "viewer@example.com", role: "customer" as const };

describe("slow stored-session restore with boot timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.mocked(configureApiClient).mockImplementation(() => {});
    useSessionStore.setState({
      status: "loading",
      user: null,
      accessToken: null,
      hasOnboarded: false,
      hydrated: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not leave a signed-in user as a guest when the timeout fires during /me", async () => {
    const memory = createMemorySecureStorage({ "matinee.refreshToken": "stored-refresh" });
    const authStorage = createAuthStorage(memory);
    const actions = createAuthActions({ store: useSessionStore, storage: authStorage });

    let finishMe!: () => void;
    const meDeferred = new Promise<void>((resolve) => {
      finishMe = resolve;
    });

    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === "/auth/refresh") {
        return fakeResponse({
          status: 200,
          body: { accessToken: "fresh-access", refreshToken: "rotated-refresh" },
        });
      }
      if (path === "/me") {
        await meDeferred;
        return fakeResponse({ status: 200, body: user });
      }
      return fakeResponse({ status: 404 });
    });

    const onTimedOut = vi.fn();
    const onError = vi.fn();
    const stop = startBootGuard({
      store: useSessionStore,
      restore: async () => {
        configureSessionClient();
        const onboarded = await authStorage.readOnboarded();
        useSessionStore.getState().setHasOnboarded(onboarded);
        await actions.restore();
      },
      onTimedOut,
      onError,
    });

    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    expect(apiFetch).toHaveBeenCalledWith(
      "/me",
      expect.objectContaining({ headers: { Authorization: "Bearer fresh-access" } }),
    );

    vi.advanceTimersByTime(BOOT_TIMEOUT_MS);
    expect(onTimedOut).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().status).toBe("guest");

    finishMe();
    for (let i = 0; i < 20; i += 1) await Promise.resolve();

    expect(onError).not.toHaveBeenCalled();
    expect(useSessionStore.getState().status).toBe("signedIn");
    expect(useSessionStore.getState().user).toEqual(user);
    expect(useSessionStore.getState().accessToken).toBe("fresh-access");
    expect(memory.snapshot()["matinee.refreshToken"]).toBe("rotated-refresh");

    stop();
  });
});
