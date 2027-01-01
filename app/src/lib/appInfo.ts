import Constants from "expo-constants";

export const APP_NAME = "Matinee";
export const APP_VERSION_FALLBACK = "1.0.0";

export function getAppVersion(): string {
  const version = Constants.expoConfig?.version;
  return typeof version === "string" && version.trim().length > 0
    ? version.trim()
    : APP_VERSION_FALLBACK;
}
