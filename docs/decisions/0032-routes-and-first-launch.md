# 0032: Route tree, session boot and first launch

Status: Accepted
Date: 2026-12-25
Source: Phase 8a Task 3

## Context
The root layout must hold the splash until fonts and session restore finish, and must route first-launch users through onboarding then welcome while signed-in users never see onboarding. Expo Router tabs do not inherit params.

## Decision
- `useSessionStore` (Zustand) holds `status` (`loading | guest | signedIn`), `user`, `accessToken` in memory only, `hasOnboarded` and `hydrated`.
- `configureSessionClient()` wires `configureApiClient` to the store and `matinee.refreshToken` in SecureStore.
- Boot reads `matinee.onboarded`, calls `authActions.restore()` (`refreshSession` then `GET /me`), then sets `hydrated`. Restore `NetworkError`/`TimeoutError` keeps the refresh token and starts as guest; refresh rejected clears local session and starts as guest.
- `initialRoute(state)` is pure: not hydrated or `loading` -> `/`; `signedIn` -> `/(tabs)`; not onboarded -> `/(onboarding)/1a`; otherwise `/welcome`.
- Route tree: `(onboarding)/1a|1b|1c`, `welcome`, `(auth)/sign-in|sign-up`, `(tabs)/index|search|tickets|account` with a custom `TabBar`. Auth screens accept optional `next` search param on stack routes only, and use `replace` after success and when switching between sign-in and sign-up.
- Sentry is initialised in `app/src/lib/sentry.ts` only when `EXPO_PUBLIC_SENTRY_DSN` is set; `beforeSend` strips request bodies, headers, emails and tokens. `app/.env.example` documents the ingest-only DSN.

## Consequences
- Signed-in users always land on the tabs, even if they never completed onboarding.
- A restore network failure does not sign the user out; the next authed call retries the single-flight refresh.
