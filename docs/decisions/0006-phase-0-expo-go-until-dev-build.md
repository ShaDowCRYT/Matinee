# 0006: Phase 0 runs in Expo Go until the first native module

Status: Accepted (Closed in Phase 7 by 0030)
Date: 2026-12-08
Source: Phase 0, developer decision (temporary exception to AGENTS.md section 2)

## Context

AGENTS.md section 2 locks the app to an Android EAS development build and says "not Expo Go". Phase 0 ships only an Expo app shell with no native modules, and `expo-dev-client` was removed to keep Phase 0 small.

## Decision

Phase 0 uses Expo Go because there are no native modules yet. `expo-dev-client` and the EAS development build come back in the first phase that adds a native module (Phase 7 at the latest). AGENTS.md section 2 still applies after that.

## Why

Without a native module, Expo Go runs the shell on port `8082` with no EAS build, which is enough to prove the Phase 0 health check. A development build adds setup cost Phase 0 does not need.

## Consequences

- The Phase 0 exit check runs the shell in Expo Go on port `8082`.
- Before the first native-module phase, reinstall `expo-dev-client` and create the EAS development build.
- This is a Phase 0-only exception; the locked stack in AGENTS.md section 2 is unchanged.

## Closed in Phase 7

Replaced by `docs/decisions/0030-dev-build.md`. The app now uses an Android EAS development build (dev client), not Expo Go.
