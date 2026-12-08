<!-- Copied from rota: docs/decisions/0002-typescript-version-for-eslint.md (9eb0544). Changes: extended with the @typescript-eslint 8.74.0 pin/override for server and app. -->

# 0002: Pin TypeScript and typescript-eslint versions

Status: Accepted
Date: 2026-12-08
Source: Phase 0 (server Task 3, app Task 4); adapted from Rota decision 0002.

## Context

- The server runs TypeScript `6.0.3`, the latest version inside the peer range that `typescript-eslint` supports (`>=4.8.4 <6.1.0`). Pinning it lets ESLint install without `--force` or `--legacy-peer-deps`.
- `eslint-config-expo` depends on `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` with a caret range (`^8.59.0`). During Phase 0 setup, npm resolved that to `8.75.0`, but the local npm cache (shared with the Rota checkout) had stale metadata and no matching tarballs, so `npm install` failed with `ETARGET`.
- Versions `8.74.0` are already cached and installed in the server, so pinning to `8.74.0` installs cleanly and keeps the server and app on identical ESLint TypeScript tooling.

## Decision

- Server: pin `typescript-eslint` to `8.74.0` in `server/package.json` devDependencies.
- App: add `overrides` for `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` to `8.74.0` in `app/package.json`.
- Do not use `--force` or `--legacy-peer-deps`.
- Lock files must be generated with `npm install --prefer-online`, never from the offline cache, and checked with `npm ci` before pushing.

## Why

Stale npm cache lacked the newer `8.75.x` metadata/tarballs, and pinning to the cached `8.74.0` keeps server and app versions identical.

## When to remove

Remove the pin/overrides once the registry/cache is fresh and we deliberately upgrade both projects together (for example, after a clean online `npm ci` in CI), or when `typescript-eslint` supports TypeScript 7; then upgrade TypeScript, `typescript-eslint`, and the app overrides as one change.

## Consequences

- ESLint installs and runs with the recommended rules in both `server` and `app`.
- No TypeScript-only syntax changes; build, type check, and tests are unchanged.
- `npm audit` may report moderate advisories in the dependency tree; these are not auto-fixed.
