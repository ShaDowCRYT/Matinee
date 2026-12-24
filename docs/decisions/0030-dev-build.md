# 0030: Android EAS development build

Status: Accepted
Date: 2026-12-23
Source: Phase 7

## Context
Decision 0006 temporarily allowed Expo Go for Phase 0 (no native modules). Phase 7 adds native modules and requires a dev client.

## Decision
- Use an Android EAS development build (dev client), not Expo Go.
- `app/app.config.js`: Android package `com.shadowcryt.matinee`, scheme `matinee`, plugins include expo-router/expo-secure-store/expo-font/expo-dev-client.
- `app/eas.json`: `development` profile with `developmentClient: true`, `distribution: internal`, Android `buildType: apk`.
- No secrets and no private `EXPO_PUBLIC_` values. API URL remains `EXPO_PUBLIC_API_URL` or Metro-host derived on port 3100.
- Dev build/run steps are documented in `docs/DEV-BUILD.md`.

## Consequences
- Closes the Expo Go deviation from decision 0006.
- Native-module work uses `npx expo start --dev-client --port 8082` and the installed dev APK.
