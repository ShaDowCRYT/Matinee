# 0024: Waiting-room implementation (Phase 6)

Status: Accepted
Date: 2026-12-19
Source: Phase 6 (PRD F6 TRF-1, TRF-2, TRF-3, decision D-10)

## Problem

Holds require a real admission check, and a surge must not turn into a large Redis write storm. D-10 already locked the mechanism: Redis sorted sets plus atomic Lua admission on each poll, with no timer worker. The remaining choice was how to satisfy TRF-2's "refreshed while the user is active" rule without contradicting HOLD-6's owner-checked admission.

## Decision

- Keep D-10 exactly: `wr:active:{showtimeId}` and `wr:queue:{showtimeId}` are sorted sets, and one Lua script handles every enter and status poll. `wr:admit:last:{showtimeId}` stores the last admission time.
- Use the developer-approved Option 1 for the TRF-2 refresh conflict: add an optional `refresh` method to `AdmissionChecker`. Call it after a successful hold and after a signed-in seat availability response. A refresh failure is logged and ignored; it never changes a successful `201` hold or `200` availability response.
- The refresh Lua script only extends an existing active membership for the same user and never creates one. The admission check reads the active score and fails closed with `503 HOLDS_UNAVAILABLE` when Redis is unavailable.
- Admission lifetime, active limit, and admission rate are configuration values, not constants in business logic. All three keys get a long safety TTL.
- Waiting-room status polling and seat availability polling are not rate limited. They are designed for polling and re-check admission on every call.

## Consequences

- HOLD-6 is now enforced by real Redis state instead of the Phase 4 allow-all checker.
- There is no background timer to reconcile, so admission happens only when a user is active.
- A failed refresh may shorten an active session slightly, but it can never admit an unauthorised user or break a successful hold.
- Redis-down behavior is explicit: no admission, no hold, no silent fallback.

## Alternatives considered

- Refreshing before the hold check was rejected because it could create activity for a hold that never succeeded.
- Turning a refresh failure into an error was rejected because TRF-2 says refresh happens while the user is active, not as a second admission gate.
