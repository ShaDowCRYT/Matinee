import { describe, expect, it, vi } from "vitest";

import { createMemorySecureStorage } from "../../lib/secureStorage";
import {
  createThemePreferenceStorage,
  parseThemePreference,
  THEME_KEY,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCE_OPTIONS,
} from "./themePreference";

describe("theme preference", () => {
  it("parses only system, dark and light and defaults to system", () => {
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("system")).toBe("system");
    expect(parseThemePreference("sepia")).toBe("system");
    expect(parseThemePreference(null)).toBe("system");
    expect(THEME_PREFERENCE_OPTIONS.map((option) => option.key)).toEqual([
      "system",
      "dark",
      "light",
    ]);
    expect(THEME_PREFERENCE_LABELS).toEqual({
      system: "System",
      dark: "Dark",
      light: "Light",
    });
  });

  it("saves and reads the choice in SecureStore key matinee.theme", async () => {
    const memory = createMemorySecureStorage();
    const storage = createThemePreferenceStorage(memory);

    await storage.write("dark");
    expect(memory.snapshot()[THEME_KEY]).toBe("dark");
    await expect(storage.read()).resolves.toBe("dark");

    await storage.write("light");
    await expect(storage.read()).resolves.toBe("light");
  });

  it("falls back to system and never throws when SecureStore fails", async () => {
    const failing = {
      get: vi.fn(async () => {
        throw new Error("secure store unavailable");
      }),
      set: vi.fn(async () => {
        throw new Error("secure store unavailable");
      }),
      remove: vi.fn(async () => undefined),
    };
    const storage = createThemePreferenceStorage(failing);

    await expect(storage.read()).resolves.toBe("system");
    await expect(storage.write("dark")).resolves.toBeUndefined();
  });
});
