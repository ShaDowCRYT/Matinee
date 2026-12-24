import React, { createContext, useContext, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

import { tokens, type ColorTokens, type ThemeName } from "./tokens";

export type UseTheme = {
  scheme: ThemeName;
  color: ColorTokens;
  toggle?: () => void;
  setScheme: (scheme: ThemeName) => void;
};

const ThemeContext = createContext<UseTheme | null>(null);

export function resolveScheme(scheme: string | null | undefined): ThemeName {
  return scheme === "dark" ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = resolveScheme(useColorScheme());
  const [override, setOverride] = useState<ThemeName | null>(null);
  const scheme = override ?? systemScheme;

  const value = useMemo<UseTheme>(
    () => ({
      scheme,
      color: tokens.color[scheme],
      toggle: () => setOverride((current) => ((current ?? systemScheme) === "dark" ? "light" : "dark")),
      setScheme: (next) => setOverride(next),
    }),
    [scheme, systemScheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): UseTheme {
  const value = useContext(ThemeContext);
  if (value) return value;
  const scheme: ThemeName = "light";
  return {
    scheme,
    color: tokens.color[scheme],
    toggle: () => undefined,
    setScheme: () => undefined,
  };
}
