import { apiFetch, type ApiFetchOptions } from "../../api/client";
import { ensureOk, isRecord, parseJson } from "../../api/responses";
import { ApiError } from "../../api/errors";
import type { FetchResponse } from "../../api/types";

type AuthFetchLike = (path: string, init?: ApiFetchOptions) => Promise<FetchResponse>;

export type AuthUser = {
  id: string;
  email: string;
  role: "customer" | "admin";
};

export type AuthResult = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
};

export type RefreshResult = {
  accessToken: string;
  refreshToken: string;
};

function parseUser(value: unknown): AuthUser {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.email !== "string") {
    throw new ApiError(200, "UNKNOWN_ERROR");
  }
  const role = value.role === "admin" ? "admin" : "customer";
  return { id: value.id, email: value.email, role };
}

function parseAuthResult(value: unknown): AuthResult {
  if (!isRecord(value)) throw new ApiError(200, "UNKNOWN_ERROR");
  const accessToken = value.accessToken;
  const refreshToken = value.refreshToken;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new ApiError(200, "UNKNOWN_ERROR");
  }
  return { user: parseUser(value.user), accessToken, refreshToken };
}

function parseRefreshResult(value: unknown): RefreshResult {
  if (!isRecord(value)) throw new ApiError(200, "UNKNOWN_ERROR");
  const accessToken = value.accessToken;
  const refreshToken = value.refreshToken;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new ApiError(200, "UNKNOWN_ERROR");
  }
  return { accessToken, refreshToken };
}

export async function signUp(
  email: string,
  password: string,
  fetcher: AuthFetchLike = apiFetch,
): Promise<AuthResult> {
  const response = await fetcher("/auth/signup", {
    method: "POST",
    json: { email, password },
  });
  await ensureOk(response, "/auth/signup", "POST");
  return parseAuthResult(await parseJson(response));
}

export async function signIn(
  email: string,
  password: string,
  fetcher: AuthFetchLike = apiFetch,
): Promise<AuthResult> {
  const response = await fetcher("/auth/login", {
    method: "POST",
    json: { email, password },
  });
  await ensureOk(response, "/auth/login", "POST");
  return parseAuthResult(await parseJson(response));
}

export async function refreshSession(
  refreshToken: string,
  fetcher: AuthFetchLike = apiFetch,
): Promise<RefreshResult> {
  const response = await fetcher("/auth/refresh", {
    method: "POST",
    json: { refreshToken },
  });
  await ensureOk(response, "/auth/refresh", "POST");
  return parseRefreshResult(await parseJson(response));
}

export async function logout(
  refreshToken: string,
  fetcher: AuthFetchLike = apiFetch,
): Promise<void> {
  const response = await fetcher("/auth/logout", {
    method: "POST",
    json: { refreshToken },
  });
  await ensureOk(response, "/auth/logout", "POST");
}

export async function logoutAll(fetcher: AuthFetchLike = apiFetch): Promise<void> {
  const response = await fetcher("/auth/logout-all", { method: "POST", auth: "required" });
  await ensureOk(response, "/auth/logout-all", "POST");
}

export async function getMe(fetcher: AuthFetchLike = apiFetch): Promise<AuthUser> {
  const response = await fetcher("/me", { method: "GET", auth: "required" });
  await ensureOk(response, "/me", "GET");
  return parseUser(await parseJson(response));
}
