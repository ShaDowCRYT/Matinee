# 0015: Atomic seat holds and owner-checked release (Phase 4)

Status: Accepted
Date: 2026-12-13
Source: Phase 4 holds (PRD F4 HOLD-1 to HOLD-6; OBS-2; TRF-7)

## Problem

Two users can tap the same seat in the same instant. A naive check-then-set ("is the seat free?" then "mark it held") lets both pass the check and both take the seat. The per-user 8-seat limit has the same race: a user firing many holds at once must never end up with 9. Releasing a seat must never delete a hold another user owns. And when Redis is down, holds must fail closed rather than silently allow a double booking.

## Decision

### One atomic hold

- A hold is executed as a single Lua script in `server/src/modules/holds/store.ts`. Redis runs a script atomically, so no other command interleaves.
- The core of the script is `SET hold:{showtimeId}:{seatId} {userId} NX EX 600`. `NX` makes exactly one user win; `EX` gives the hold its own 10-minute expiry.
- The 8-seat limit (`SCARD`) and the bookkeeping set (`SADD`/`EXPIRE`) run inside the same script. If the limit were checked in a separate round trip, a burst of parallel holds could slip past it. Keeping the `SET ... NX EX` and the limit check in one script makes both safe.
- Per-user tracking lives in `holds:user:{userId}:{showtimeId}` (a Redis set of that user's seat ids for the showtime). The script first prunes members whose `hold:*` key has already expired, so the count reflects live holds only. The set key expires with the holds.
- Named keys: `hold:{showtimeId}:{seatId}` (TTL `HOLD_TTL_SECONDS`, default 600) and `holds:user:{userId}:{showtimeId}` (TTL refreshed on each new hold).

### Hold outcomes

- `OK`: new hold won → HTTP `201`.
- `ALREADY_YOURS`: the caller already holds this seat. The script returns the remaining TTL and does **not** reset it, so re-holding does not extend a hold. → HTTP `200`.
- `TAKEN`: another user owns the seat (`SET NX` returned nil). → `409 SEAT_TAKEN`.
- `HOLD_LIMIT`: the caller already holds 8 seats on this showtime. → `409 HOLD_LIMIT`.
- `SEAT_SOLD`: a `bookings` row already exists for the seat. Checked before the hold. → `409 SEAT_SOLD`.
- `NOT_ADMITTED`: no active waiting-room admission (see decision 0017). → `403 NOT_ADMITTED`.
- `UNAVAILABLE`: Redis failed. Holds fail closed. → `503 HOLDS_UNAVAILABLE`.

Every outcome is logged once through `logOutcome` in `service.ts` (message `hold outcome`, with `outcome`, `requestId`, `userId`, `showtimeId`, `seatId`). This satisfies OBS-2.

### Owner-checked release

- Release is a second Lua script: it reads the hold key, compares the owner to the caller, and only then runs `DEL` and `SREM`. A plain `DEL` is never used, because it could remove another user's hold.
- Releasing a hold you do not own returns `NOT_OWNER` and the key stays in place → HTTP `404 HOLD_NOT_FOUND`. A non-owner learns nothing about who owns the seat.

### Validation before the hold

- The showtime must exist, be `scheduled`, and not have started (`SHOWTIME_NOT_FOUND`, `SHOWTIME_CANCELLED`, `SHOWTIME_CLOSED`).
- The seat must exist and belong to the showtime's screen (`SEAT_NOT_FOUND`).
- Admission is checked before the hold (decision 0017).

### Config

- `HOLD_TTL_SECONDS` (default 600, allowed 60–3600) and `HOLD_MAX_SEATS_PER_SHOWTIME` (default 8, allowed 1–20), validated in `server/src/config/envSchema.ts`. The PRD constants are defaults, not hard-coded values.

## Consequences

- Exactly one user wins a contested seat, and the database unique constraint on `bookings (showtime_id, seat_id)` (HOLD-5) is the final backstop if a Redis key is ever lost.
- The per-user limit holds under parallel requests because the count and the write run in one script.
- A Redis outage degrades holds to a clear `503`, never to a double booking.
- Re-holding your own seat is idempotent and does not extend the timer, which matches the app's behaviour of re-selecting a seat.
