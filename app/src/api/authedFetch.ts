// Copied from rota: app/src/api/authedFetch.ts (9eb0544). Changes: Matinee errors; new refresh token stored before access token is used; no console logging; preserves ApiFetchOptions fields on retry.
import { ApiError, SessionEndedError } from "./errors";
import type { FetchResponse } from "./types";
import type { ApiFetchOptions } from "./client";

export type RefreshResult = {
  accessToken: string;
  refreshToken: string;
};

export type AuthedFetchDeps = {
  fetcher: (path: string, init?: ApiFetchOptions) => Promise<FetchResponse>;
  getAccessToken: () => string | null;
  getRefreshToken: () => Promise<string | null>;
  saveRefreshToken: (value: string) => Promise<void>;
  refresh: (refreshToken: string) => Promise<RefreshResult>;
  setAccessToken: (accessToken: string) => void;
  clearSession: () => Promise<void> | void;
};

export function createAuthedFetch(deps: AuthedFetchDeps) {
  let refreshInFlight: Promise<string | null> | null = null;

  async function performRefresh(): Promise<string | null> {
    const stored = await deps.getRefreshToken();
    if (!stored) {
      await deps.clearSession();
      return null;
    }

    try {
      const tokens = await deps.refresh(stored);
      // Store the new refresh token before exposing or using the new access token.
      await deps.saveRefreshToken(tokens.refreshToken);
      deps.setAccessToken(tokens.accessToken);
      return tokens.accessToken;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await deps.clearSession();
        return null;
      }
      throw error;
    }
  }

  function refreshOnce(): Promise<string | null> {
    if (!refreshInFlight) {
      refreshInFlight = performRefresh().finally(() => {
        refreshInFlight = null;
      });
    }
    return refreshInFlight;
  }

  return async function authedFetch(
    path: string,
    init: ApiFetchOptions = {},
  ): Promise<FetchResponse> {
    const first = await deps.fetcher(path, withBearer(init, deps.getAccessToken()));
    if (first.status !== 401) {
      return first;
    }

    const accessToken = await refreshOnce();
    if (!accessToken) {
      throw new SessionEndedError();
    }

    const retry = await deps.fetcher(path, withBearer(init, accessToken));
    if (retry.status === 401) {
      await deps.clearSession();
      throw new SessionEndedError();
    }
    return retry;
  };
}

function withBearer(init: ApiFetchOptions, accessToken: string | null): ApiFetchOptions {
  const headers = new Headers(init.headers);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  return { ...init, headers };
}
