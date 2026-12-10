# 0010: TMDB cache TTLs and stale fallback

Status: Accepted
Date: 2026-12-10
Source: Phase 2, TMDB backend for frontend (PRD F2, decision 0036/0037)

## Problem

The server must cache TMDB data (API-3) but also keep working when TMDB is down (API-5), without caching money/auth data and without hammering TMDB on concurrent misses.

## Decision

- Cache TMDB responses in Redis (cache-aside) with a fresh TTL per kind and a stale copy kept 7 days:
  - movie details (+ credits): 24h fresh
  - genres: 7 days fresh
  - now playing: 6h fresh
  - upcoming: 6h fresh
  - search: 1h fresh
- Redis keys: `tmdb:v1:fresh:<name>` and `tmdb:v1:stale:<name>`.
- On a fresh miss call TMDB and write both copies. On TMDB failure (network/timeout/5xx/429 exhaustion or TMDB-shape error) serve the stale copy with `stale: true` and log a warning. If there is no stale copy, return 503 `TMDB_UNAVAILABLE`.
- Single-flight: identical misses in one process share one in-flight Promise (in-memory Map, removed when settled). This is request coalescing, not a rate limiter.
- Redis errors fail open (read/write errors are logged and the code falls back to TMDB / no-cache), matching decision 0037. Never cache holds/orders/payment/ledger/webhook/idempotency/waiting-room data (not applicable here).

## Why

- Fresh TTLs match how fast the data changes (details/genres slow, lists moderate, search fast) and keep TMDB usage low.
- A 7-day stale copy lets the app keep showing films during a TMDB outage (API-5) instead of failing hard.
- Single-flight prevents a burst of identical requests from multiplying TMDB calls.
- Fail-open cache preserves availability; the TMDB token stays server-only.
