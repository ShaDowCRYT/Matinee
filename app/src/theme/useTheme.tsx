import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

import {
  themePreferenceStorage,
  type ThemePreference,
} from "../features/settings/themePreference";
import { tokens, type ColorTokens, type ThemeName } from "./tokens";

export type UseTheme = {
  scheme: ThemeName;
  preference: ThemePreference;
  color: ColorTokens;
  toggle?: () => void;
  setScheme: (scheme: ThemeName) => void;
  setPreference: (preference: ThemePreference) => void;
};

const ThemeContext = createContext<UseTheme | null>(null);

export function resolveScheme(scheme: string | null | undefined): ThemeName {
  return scheme === "dark" ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = resolveScheme(useColorScheme());
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const scheme = preference === "system" ? systemScheme : preference;

  useEffect(() => {
    let active = true;
    void themePreferenceStorage.read().then((stored) => {
      if (active && stored !== "system") setPreferenceState(stored);
    });
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void themePreferenceStorage.write(next);
  }, []);

  const value = useMemo<UseTheme>(
    () => ({
      scheme,
      preference,
      color: tokens.color[scheme],
      toggle: () => setPreference(scheme === "dark" ? "light" : "dark"),
      setScheme: (next) => setPreference(next),
      setPreference,
    }),
    [scheme, preference, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): UseTheme {
  const value = useContext(ThemeContext);
  if (value) return value;
  const scheme: ThemeName = "light";
  return {
    scheme,
    preference: "system",
    color: tokens.color[scheme],
    toggle: () => undefined,
    setScheme: () => undefined,
    setPreference: () => undefined,
  };
}
