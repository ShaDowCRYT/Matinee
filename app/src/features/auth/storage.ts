import { secureStorage, type SecureStorage } from "../../lib/secureStorage";

export const REFRESH_TOKEN_KEY = "matinee.refreshToken";
export const ONBOARDED_KEY = "matinee.onboarded";

export function createAuthStorage(storage: SecureStorage = secureStorage) {
  return {
    readRefreshToken: () => storage.get(REFRESH_TOKEN_KEY),
    saveRefreshToken: (value: string) => storage.set(REFRESH_TOKEN_KEY, value),
    clearRefreshToken: () => storage.remove(REFRESH_TOKEN_KEY),
    readOnboarded: async () => (await storage.get(ONBOARDED_KEY)) === "1",
    markOnboarded: () => storage.set(ONBOARDED_KEY, "1"),
  };
}

export type AuthStorage = ReturnType<typeof createAuthStorage>;
