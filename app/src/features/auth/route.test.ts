import { describe, expect, it } from "vitest";

import { initialRoute } from "./route";

describe("initialRoute", () => {
  it("waits for hydration", () => {
    expect(initialRoute({ hydrated: false, hasOnboarded: true, status: "loading" })).toBe("/");
  });

  it("sends signed-in users straight to the tabs even if they never onboarded", () => {
    expect(initialRoute({ hydrated: true, hasOnboarded: false, status: "signedIn" })).toBe("/(tabs)");
  });

  it("sends first-launch guests to onboarding 1a", () => {
    expect(initialRoute({ hydrated: true, hasOnboarded: false, status: "guest" })).toBe("/(onboarding)/1a");
  });

  it("sends returning guests to welcome", () => {
    expect(initialRoute({ hydrated: true, hasOnboarded: true, status: "guest" })).toBe("/welcome");
  });
});
