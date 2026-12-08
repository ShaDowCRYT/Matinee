// Copied from rota: app/src/theme/useTheme.ts (9eb0544). Changes: removed the settings store; theme follows the system color scheme only.
import { useColorScheme } from "react-native";

import { getTheme } from "./tokens";

export function useTheme() {
  const scheme = useColorScheme();
  return getTheme(scheme === "dark" ? "dark" : "light");
}
