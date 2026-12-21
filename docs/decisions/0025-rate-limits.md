# 0025: Phase 6 rate limits (Phase 6)

Status: Accepted
Date: 2026-12-19
Source: Phase 6 (PRD F6 TRF-4, PAY-12; Rota decision 0013)

## Problem

TRF-4 requires Redis rate limits per user and per IP on surge-sensitive routes. The Phase 1 limiter only covered auth routes, and checkouts needed their own per-user limit. The response must include `Retry-After`, and a Redis outage must not let a surge through.

## Decision

- Keep the copied Rota fixed-window limiter shape but move the counter work into one Redis Lua command that returns both the count and the key's remaining TTL.
- Add a shared `createFixedWindowRateLimiter` helper. Route limiters use Redis, fail closed with `503 RATE_LIMIT_UNAVAILABLE`, and return `429 RATE_LIMITED` with `Retry-After` derived from the actual remaining window.
- Apply per-IP limits before authentication and per-user limits after authentication. User IDs and IP addresses are hashed into keys and never logged.
- Defaults are 30/120 per minute for hold and release, 10/30 for checkout, 20/120 for waiting-room enter, and 60 per minute for movie search. All are environment-configurable with names in `server/.env.example`.
- Waiting-room status polls and seat availability polls are exempt. They already re-check admission on every call and are designed around a 3-second poll.
- Login and signup limits stay as decided in `docs/decisions/0009-auth-and-roles.md`.

## Consequences

- One user cannot exhaust a route by changing IP, and many IPs cannot exhaust it by sharing one account.
- A Redis outage stops writes instead of allowing unlimited traffic.
- The k6 Phase 9 test must use separate users so the per-user hold limit is not the thing being measured.
