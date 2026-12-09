# 0007: Google sign-in deferred (Phase 1)

Status: Accepted
Date: 2026-12-09
Source: Phase 1 platform (PRD D-4)

## Decision
Do not implement Google sign-in in Phase 1.

## Why
Rota's Google module depends on a native library flow that does not run in Expo Go and would need a Matinee-specific Google OAuth client tied to the app package/build. The EAS development build does not exist yet (Phase 7/8 path).

## Consequence
- Phase 1 auth is email/password only.
- `users.password_hash` is NOT NULL in Phase 1.
- Revisit Google sign-in after the EAS development build exists; record a new decision before adding it.
