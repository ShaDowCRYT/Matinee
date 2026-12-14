# 0016: Live seat availability by 3-second polling (Phase 4)

Status: Accepted
Date: 2026-12-13
Source: Phase 4 holds (PRD F3 SHOW-4, SHOW-5; F6 TRF-5; decision D-5)

## Problem

The seat screen must show which seats are `available`, `held`, `held_by_you`, or `sold`, and it must stay close to real time. Decision D-5 chose polling every 3 seconds against a cheap endpoint instead of WebSockets or SSE. This record fixes the endpoint's shape, its cost, and what it never does.

## Decision

### Endpoint

- `GET /showtimes/:id/availability`, with optional auth. Guests may call it (the seat map is public per the permission matrix); a guest simply gets no `myHolds`.
- Response body:
  - `showtimeId`
  - `soldSeatIds`: seat ids with a `bookings` row for this showtime.
  - `heldSeatIds`: seats currently held by someone else.
  - `myHolds`: `{ seatId, expiresAt }[]` for the caller's own holds, so the app can show the hold timer.
  - `pollAfterMs`: `3000`, the interval the app should wait before its next poll.
  - `serverTime`: ISO timestamp so the app aligns the hold timer with the server clock, not the phone clock.

### Merge rules

- **Sold beats held.** If a seat is both sold and still has a leftover hold key, it is reported only in `soldSeatIds` and removed from the held set. The database is the source of truth for ownership.
- **`myHolds` is only for the caller.** A hold whose owner equals the caller's user id goes to `myHolds`; every other hold goes to `heldSeatIds`.
- **Guests get an empty `myHolds`.** Without a user id every live hold is reported in `heldSeatIds`.

### Cost

- Sold seats are cached for 2 seconds at `seatmap:sold:{showtimeId}` (TRF-5). A newly paid booking invalidates this key (Phase 5); until then a sold change can take up to 2 seconds to appear, which is within the 3-second poll.
- The seat id list for the screen layout is cached for 24 hours at `seatmap:layout:{screenId}`; the physical layout is static.
- The only live read is one Redis `MGET` of the showtime's `hold:{showtimeId}:{seatId}` keys. `PTTL` is read only for the caller's own holds, which is at most the 8-seat limit. This keeps the endpoint cheap enough to poll from every open seat screen.
- Hold keys themselves are never cached; they are the source of truth for holds.

### Failure behaviour

- If Redis cannot be read, the endpoint returns `503 AVAILABILITY_UNAVAILABLE` rather than guessing. Availability depends on the hold keys, so serving a best-effort answer could show a taken seat as free. This is a fail-closed read, distinct from the fail-open rule for TMDB cache reads.
- The cache wrapper (sold list, layout) still fails open to Postgres, so a cache problem does not fail the request.

### Why polling, not sockets

- D-5 is confirmed: 3-second polling. Polling needs no sticky connections, no socket server on Render's free plan, and no client reconnection logic. At the poll interval the endpoint does one cache read plus one `MGET`, so it stays cheap under load. The PRD load test covers it.

## Consequences

- The seat map is near real time (within the 3-second poll plus the 2-second sold cache) without a live connection.
- The endpoint never leaks who holds a seat, only that it is held, except the caller's own seats.
- Phase 8's seat screen consumes `pollAfterMs` and `serverTime` to drive polling and the hold countdown; no screen work is done in this phase.
