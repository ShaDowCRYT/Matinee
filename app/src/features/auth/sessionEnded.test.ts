import { describe, expect, it } from "vitest";

import { SESSION_ENDED_MESSAGE, SESSION_ENDED_ROUTE } from "./sessionEnded";
import { useSessionStore } from "./session";

describe("session ended state", () => {
  it("clears the session and marks a one-time notice", () => {
    useSessionStore.setState({
      status: "signedIn",
      user: { id: "u1", email: "ada@example.com", role: "customer" },
      accessToken: "access",
      sessionEndedNotice: false,
    });

    useSessionStore.getState().markSessionEnded();

    expect(useSessionStore.getState()).toMatchObject({
      status: "guest",
      user: null,
      accessToken: null,
      sessionEndedNotice: true,
    });
    expect(SESSION_ENDED_MESSAGE).toBe("Your session ended. Sign in again.");
    expect(SESSION_ENDED_ROUTE).toBe("/welcome");

    useSessionStore.getState().consumeSessionEndedNotice();
    expect(useSessionStore.getState().sessionEndedNotice).toBe(false);
  });
});
