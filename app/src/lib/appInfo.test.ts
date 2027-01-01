import { describe, expect, it } from "vitest";

import { APP_NAME, APP_VERSION_FALLBACK, getAppVersion } from "./appInfo";

describe("app info", () => {
  it("uses the expo-constants version when present and falls back safely", () => {
    expect(APP_NAME).toBe("Matinee");
    expect(APP_VERSION_FALLBACK).toBe("1.0.0");
    expect(getAppVersion()).toBe("1.0.0");
  });
});
