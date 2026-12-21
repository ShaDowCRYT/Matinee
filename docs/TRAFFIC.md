# Matinee traffic control

This document records the server-side surge controls for Phase 6. The app is not changed in this phase; the app-side designed `429` and `503` state remains a later UI task.

## Waiting room (TRF-1, TRF-2, TRF-3, D-10)

- A signed-in user must enter a showtime waiting room before holding seats. Holds call the real Redis admission checker; an active admission is required.
- Endpoints:
  - `POST /showtimes/:showtimeId/waiting-room/enter`
  - `GET /showtimes/:showtimeId/waiting-room/status`
  - `POST /showtimes/:showtimeId/waiting-room/leave`
- Showtime must exist, be `scheduled`, and start in the future. Unknown or closed showtimes keep the existing `404` and `409` codes.
- Redis keys for each showtime:
  - `wr:active:{showtimeId}` — sorted set of admitted users scored by expiry time in milliseconds.
  - `wr:queue:{showtimeId}` — sorted set of waiting users scored by join time in milliseconds.
  - `wr:admit:last:{showtimeId}` — last admission time in milliseconds.
- One atomic Lua script handles each `enter` and `status` call. There is no timer worker. The script expires stale admissions, admits up to `WAITING_ROOM_ADMIT_PER_SECOND` per second while active slots are free, then moves the queue front into the active set.
- The first users are admitted at once while slots are free and the queue is empty. Once slots are full, later users queue with their join time. Repeating `enter` keeps the user's original place.
- Status returns `pollAfterSeconds: 3`. A queued response includes `position` and `estimatedWaitSeconds = ceil(position / WAITING_ROOM_ADMIT_PER_SECOND)`. An admitted response includes `admittedUntil`.
- `leave` removes the user from both the active and queue sets with one Lua command.
- All three keys get a TTL of `WAITING_ROOM_ADMISSION_SECONDS + 3600`.
- Admission refresh is owner-only and never creates an admission. After a successful hold, and when a signed-in user polls seat availability, the server tries to extend that user's existing admission. A refresh failure is logged and ignored; the successful hold or availability response is unchanged. This is the refresh option approved for the TRF-2 conflict.
- Waiting-room admissions are never cached. A Redis failure on enter, status, leave, or admission check returns `503 WAITING_ROOM_UNAVAILABLE` or `503 HOLDS_UNAVAILABLE` rather than admitting or holding seats.

## Configuration (TRF-3)

| Name | Default | Meaning |
| --- | --- | --- |
| `WAITING_ROOM_ACTIVE_LIMIT` | `200` | Maximum admitted users per showtime. |
| `WAITING_ROOM_ADMIT_PER_SECOND` | `5` | Queue admissions per second. |
| `WAITING_ROOM_ADMISSION_SECONDS` | `600` | Admission lifetime. |
| `MAX_INFLIGHT_REQUESTS` | `200` | In-flight request guard limit. |
| `RATE_LIMIT_*` | see `.env.example` | Per-route fixed-window limits. |

All values are validated with Zod in `server/src/config/envSchema.ts`. `.env.example` lists names only.

## Rate limits (TRF-4, PAY-12)

- All new limits are Redis fixed-window counters in one Lua command. No in-memory counters are used.
- Per-IP limiter runs before authentication. Per-user limiter runs after authentication.
- Redis records the count and remaining window time; `429 RATE_LIMITED` includes `Retry-After` in seconds, rounded up from the key's remaining TTL.
- Redis failure on a limited route returns `503 RATE_LIMIT_UNAVAILABLE`; it does not fail open.

| Route | Per user/min | Per IP/min |
| --- | ---: | ---: |
| `POST /showtimes/:id/holds` | 30 | 120 |
| `DELETE /showtimes/:id/holds/:seatId` | 30 | 120 |
| `POST /orders/checkout` | 10 | 30 |
| `POST /showtimes/:id/waiting-room/enter` | 20 | 120 |
| `GET /movies/search` | — | 60 |

- Waiting-room status polls and seat availability polls are deliberately not rate limited: they are designed for frequent polling and already re-check admission.
- Login and signup limits remain the Phase 1 rules recorded in `docs/decisions/0009-auth-and-roles.md`.

## Caching (TRF-5)

- TMDB data keeps the TTL and stale-copy rules in `docs/decisions/0010-tmdb-cache-ttls-and-stale.md`.
- Seat layouts use the long static TTL in `docs/decisions/0014-catalogue-caching.md`.
- Showtime lists are cached for 5 minutes. Admin cancellation deletes the affected cinema and movie showtime-list keys; repeated cancellation with no new status change does not invalidate again.
- Sold seats are cached for 2 seconds at `seatmap:sold:{showtimeId}`. A newly paid booking deletes that key.
- Hold keys, orders, payment status, ledger rows, webhook events, idempotency records, and waiting-room admissions are never cached.

## Graceful failure (TRF-6, TRF-7)

- The overload guard runs before the webhook mount and body parsing. At or above `MAX_INFLIGHT_REQUESTS`, it returns `503 SERVER_BUSY` with `Retry-After: 2` and does not enter the route.
- `GET /health` and `POST /webhooks/flutterwave` are exempt so readiness checks and verified payment callbacks are not dropped by the guard.
- Holds, checkout, rate limits, and waiting-room operations fail closed when Redis is down. The database unique constraint on `(showtime_id, seat_id)` remains the final guard against double booking.
- TMDB cache reads still fail open and serve stale TMDB data when TMDB or Redis is unavailable.
- The app-side "Busy right now" screen with a retry button is not part of this server-only phase.

## Load test (TRF-8)

- The 500-user k6 same-seat test belongs to Phase 9. It must run against local Docker, never Neon or Upstash, and its report belongs in `load-tests/REPORT.md`.

## Local proof

- `npm run waiting-room:check` runs against local Docker Redis only (`127.0.0.1:6390`).
- It proves admission under the limit, queue position, estimated wait, admission rate, TTLs, owner-only refresh, admission checks, `429` with `Retry-After`, and `503` fail-closed behavior.
- Full captured output is in `docs/proofs/phase-6-traffic-check.txt`.
