# 0034: Seat flow, polling, and hold UX

Date: 2026-12-27
Status: Accepted

## Context
Phase 8c adds the signed-in booking entry flow (waiting room + seat selection) on the app. The server already owns admission, holds, availability, and pricing. The app must mirror server response shapes and never decide seat ownership, money, or payment success.

## Decisions
1. **Booking routes as a stack outside tabs:** `/book/[showtimeId]` (gate+enter), `/book/[showtimeId]/waiting`, `/book/[showtimeId]/seats`, `/book/[showtimeId]/checkout` (placeholder). The stack has no tab bar, so the full flow is tab-free.
2. **Guest gate:** guests see a bottom sheet asking them to sign in or create an account; auth routes receive `next=/book/<showtimeId>` and return to the gate after auth.
3. **Waiting room polling:** status is polled every `pollAfterSeconds` from the server (default 3s fallback). Polling pauses on blur/background and refetches immediately on focus/foreground. Admitted users get the `success` notification haptic (respecting reduce motion) and are routed to seats; `not_in_queue` shows rejoin.
4. **Seat availability polling:** seat map layout is fetched once (`staleTime` 10 min). Availability polls every `pollAfterMs` (default 3000). Polling pauses on blur/background and refetches on return.
5. **Server clock offset:** `lib/serverClock.ts` stores `serverTime - Date.now()` per availability response; hold countdown uses earliest `myHolds.expiresAt` minus corrected now. Expiry triggers refetch and an expired state when no holds remain.
6. **Optimistic holds:** `features/booking/optimisticSeats.ts` keeps a per-seat `pending`/`inFlight` map; a second tap on a seat with a request in flight is ignored. While pending, server data for that seat is ignored and the optimistic state is shown. A confirmed hold/release immediately updates local `server.myHolds`, increments a monotonic `epoch`, and invalidates availability once; any availability response whose captured `requestEpoch` is older than the current `epoch` is discarded, so a stale poll cannot remove a newly held seat. Failures roll back and map by error code (`SEAT_TAKEN`/`SEAT_SOLD` toast, `HOLD_LIMIT` info, `NOT_ADMITTED` route to waiting room without releasing existing holds, `HOLDS_UNAVAILABLE`/`SERVER_BUSY` busy state with Retry-After retry, `429` rate-limit toast).
7. **Leave behavior:** leaving seats with held seats asks for confirmation and best-effort releases holds; continuing to checkout does not release.

## Deviations
- Figma subtotal line in footer is not shown/calculated on the client because the server prices the order at checkout; the footer shows "<price> per seat" from showtime `priceCents`.
- Waiting-room "Updated N s ago" is based on local last-successful-poll time (UI-only), not a server timestamp.
- Seat map uses the existing Phase 7 SeatMap component and tokens; no new seat visual states were added.
