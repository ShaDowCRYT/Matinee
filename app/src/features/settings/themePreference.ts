import { secureStorage, type SecureStorage } from "../../lib/secureStorage";

export const THEME_KEY = "matinee.theme";

export type ThemePreference = "system" | "dark" | "light";

export const THEME_PREFERENCE_OPTIONS: readonly { key: ThemePreference; label: string }[] = [
  { key: "system", label: "System" },
  { key: "dark", label: "Dark" },
  { key: "light", label: "Light" },
];

export const THEME_PREFERENCE_LABELS: Record<ThemePreference, string> = {
  system: "System",
  dark: "Dark",
  light: "Light",
};

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  if (value === "dark" || value === "light" || value === "system") return value;
  return "system";
}

export function createThemePreferenceStorage(storage: SecureStorage = secureStorage) {
  return {
    read: async (): Promise<ThemePreference> => {
      try {
        return parseThemePreference(await storage.get(THEME_KEY));
      } catch {
        return "system";
      }
    },
    write: async (preference: ThemePreference): Promise<void> => {
      try {
        await storage.set(THEME_KEY, preference);
      } catch {
        // A storage failure must not break the appearance toggle.
      }
    },
  };
}

export const themePreferenceStorage = createThemePreferenceStorage();
