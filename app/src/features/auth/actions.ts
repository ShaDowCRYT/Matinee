import { apiFetch, configureApiClient } from "../../api/client";
import { ApiError, NetworkError, TimeoutError } from "../../api/errors";
import { refreshSession, getMe, logout, logoutAll, signIn as signInApi, signUp as signUpApi } from "./api";
import { useSessionStore } from "./session";
import { createAuthStorage, type AuthStorage } from "./storage";

export type AuthActionsDeps = {
  store: typeof useSessionStore;
  storage: AuthStorage;
};

export function createAuthActions(deps: AuthActionsDeps) {
  async function restore(): Promise<void> {
    const stored = await deps.storage.readRefreshToken();
    if (!stored) {
      deps.store.getState().setGuest();
      return;
    }

    try {
      const tokens = await refreshSession(stored);
      await deps.storage.saveRefreshToken(tokens.refreshToken);
      const user = await getMe((path, init) =>
        apiFetch(path, {
          ...init,
          auth: "none",
          headers: { Authorization: `Bearer ${tokens.accessToken}` },
        }),
      );
      deps.store.getState().setSignedIn(user, tokens.accessToken);
    } catch (error) {
      if (error instanceof NetworkError || error instanceof TimeoutError) {
        deps.store.getState().setGuest();
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        await deps.storage.clearRefreshToken();
        deps.store.getState().markSessionEnded();
        return;
      }
      await deps.storage.clearRefreshToken();
      deps.store.getState().clear();
    }
  }

  async function completeSignIn(result: Awaited<ReturnType<typeof signInApi>>): Promise<void> {
    await deps.storage.saveRefreshToken(result.refreshToken);
    deps.store.getState().setSignedIn(result.user, result.accessToken);
  }

  async function signIn(email: string, password: string): Promise<void> {
    await completeSignIn(await signInApi(email, password));
  }

  async function signUp(email: string, password: string): Promise<void> {
    await completeSignIn(await signUpApi(email, password));
  }

  async function signOut(): Promise<void> {
    const stored = await deps.storage.readRefreshToken();
    try {
      if (stored) {
        await logout(stored);
      }
    } catch {
    } finally {
      await clearLocal();
    }
  }

  async function signOutAll(): Promise<void> {
    try {
      await logoutAll();
    } catch {
    } finally {
      await clearLocal();
    }
  }

  async function clearLocal(): Promise<void> {
    await deps.storage.clearRefreshToken();
    deps.store.getState().clear();
  }

  async function endSession(): Promise<void> {
    await deps.storage.clearRefreshToken();
    deps.store.getState().markSessionEnded();
  }

  return { restore, signIn, signUp, signOut, signOutAll, clearLocal, endSession };
}

export function configureSessionClient(): void {
  configureApiClient({
    getAccessToken: () => useSessionStore.getState().accessToken,
    getRefreshToken: () => authStorage.readRefreshToken(),
    saveRefreshToken: (value) => authStorage.saveRefreshToken(value),
    setAccessToken: (accessToken) => useSessionStore.getState().setAccessToken(accessToken),
    clearSession: () => authActions.endSession(),
    refresh: (refreshToken) => refreshSession(refreshToken),
    fetcher: undefined,
  });
}

export const authStorage = createAuthStorage();
export const authActions = createAuthActions({ store: useSessionStore, storage: authStorage });
