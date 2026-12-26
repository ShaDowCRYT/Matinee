# 0031: API client, error mapping and single-flight token refresh

Status: Accepted
Date: 2026-12-25
Source: Phase 8a Task 2

## Context
The app needs one API client that enforces a 15 second timeout, sends JSON bodies and an optional `Idempotency-Key`, maps server errors to safe copy, and keeps the single-flight refresh behaviour copied from Rota (the server treats a reused refresh token as theft). Tests must run on Node with no `.env` and no environment variables and must not render React components.

## Decision
- `app/src/api/client.ts` owns `apiFetch` with `auth: "none" | "optional" | "required"`, `json`, `idempotencyKey`, `timeoutMs` (default `REQUEST_TIMEOUT_MS = 15000`) via `AbortController`, and `getApiUrl()` via `resolveApiUrl` (port 3100).
- `app/src/api/authedFetch.ts` is copied from Rota and owns the single-flight refresh: one in-flight refresh shared by all concurrent 401s, one retry per call, and the new refresh token written to SecureStore before the new access token is exposed or used.
- A rejected refresh (401) clears local session once and throws `SessionEndedError`; a network failure during refresh leaves the stored refresh token intact.
- `app/src/api/errors.ts` holds the complete error-code table (`ApiError`, `NetworkError`, `TimeoutError`, `SessionEndedError`, `mapApiError`, `readApiFailure`). Raw server messages, status codes and stack traces are never shown. `Retry-After` is parsed to `retryAfterSeconds` and rounded up to minutes in `RATE_LIMITED` copy.
- `app/src/lib/secureStorage.ts` wraps `expo-secure-store` and exposes `createMemorySecureStorage` for tests; `app/src/features/auth/storage.ts` owns `matinee.refreshToken` and `matinee.onboarded`.
- `app/vitest.config.mts` aliases `expo-constants` and `expo-secure-store` to Node stubs in `app/src/test/` so importing app modules needs no native runtime, `__DEV__`, `.env` or env vars.
- No token, email or payment detail is passed to `console` or Sentry.
- Password rule: the server (`server/src/modules/auth/schema.ts` and `passwordPolicy.ts`) is the authority with a minimum of 10 and a maximum of 128 (see decision 0037 for the full sign-up policy). `app/src/features/auth/password.ts` shares `MIN_PASSWORD_LENGTH = 10` and `MAX_PASSWORD_LENGTH = 128` between client validation and the short-password copy ("Use at least 10 characters."); `docs/design/SPEC.md` was updated from 8 to 10 characters.
- The `@sentry/react-native/expo` plugin entry in `app/app.config.js` is a bare string with no `authToken`, org, project or upload step. It writes native `sentry.properties` that fall back to `SENTRY_ORG`/`SENTRY_PROJECT`/`SENTRY_AUTH_TOKEN` env vars, so no secret is required at build time and `npx expo config --type public --json` resolves with no `EXPO_PUBLIC_SENTRY_DSN` set. Source map upload is a Phase 10 task.

## Consequences
- Tests cover concurrent 401 single-flight, write-before-use, failed refresh, `Retry-After`, timeout, network errors, full error table and no token logging.
- Native packages `expo-secure-store`, `expo-web-browser`, `@shopify/flash-list`, `react-native-qrcode-svg` and `@sentry/react-native` require a new Android EAS dev build.
