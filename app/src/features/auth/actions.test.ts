import { beforeEach, describe, expect, it } from "vitest";

import { createMemorySecureStorage } from "../../lib/secureStorage";
import { createAuthActions } from "./actions";
import { useSessionStore } from "./session";
import { createAuthStorage, REFRESH_TOKEN_KEY } from "./storage";

describe("auth actions session end", () => {
  beforeEach(() => {
    useSessionStore.setState({
      status: "signedIn",
      user: { id: "u1", email: "ada@example.com", role: "customer" },
      accessToken: "access",
      hasOnboarded: true,
      hydrated: true,
      sessionEndedNotice: false,
    });
  });

  it("clears the refresh token and marks the session ended notice", async () => {
    const storage = createMemorySecureStorage({ [REFRESH_TOKEN_KEY]: "stored-refresh" });
    const actions = createAuthActions({
      store: useSessionStore,
      storage: createAuthStorage(storage),
    });

    await actions.endSession();

    expect(storage.snapshot()[REFRESH_TOKEN_KEY]).toBeUndefined();
    expect(useSessionStore.getState()).toMatchObject({
      status: "guest",
      user: null,
      accessToken: null,
      sessionEndedNotice: true,
    });
  });

  it("signing out clears the notice without marking a session as ended", async () => {
    const storage = createMemorySecureStorage({ [REFRESH_TOKEN_KEY]: "stored-refresh" });
    const actions = createAuthActions({
      store: useSessionStore,
      storage: createAuthStorage(storage),
    });

    await actions.signOut();

    expect(storage.snapshot()[REFRESH_TOKEN_KEY]).toBeUndefined();
    expect(useSessionStore.getState()).toMatchObject({
      status: "guest",
      user: null,
      accessToken: null,
      sessionEndedNotice: false,
    });
  });
});
