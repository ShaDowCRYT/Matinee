# 0017: Interim admission checker for holds (Phase 4)

Status: Accepted
Date: 2026-12-13
Source: Phase 4 holds (PRD F4 HOLD-6; F6 TRF-1, TRF-2; decision D-10)

## Problem

HOLD-6 says a hold requires an active waiting-room admission for that showtime. The waiting room itself is Phase 6 (F6, decision D-10), so in Phase 4 there is no real admission store yet. Phase 4 must still have the HOLD-6 contract in place, without building Phase 6 early.

## Decision

- The holds service depends on an `AdmissionChecker` interface (`server/src/modules/holds/types.ts`): `check(userId, showtimeId) => { admitted: boolean }`. The service calls it before touching Redis and, when `admitted` is false, logs `NOT_ADMITTED` and returns `403 NOT_ADMITTED`.
- The service never reaches into waiting-room state itself. It only asks the checker. This keeps the module boundary clean and means the real waiting room can replace the checker without touching holds code.
- In Phase 4 the server wires `createAllowAllAdmissionChecker()` (`server/src/modules/holds/admission.ts`), which always admits. This is the interim behaviour: holds work end to end now, exactly as they will once the waiting room exists, minus the queueing.
- The `403 NOT_ADMITTED` path is fully implemented and tested with a fake checker that returns `admitted: false` in `service.test.ts`, so the rule is proven before the waiting room is built.

## Phase 6 handover

- Phase 6 replaces `createAllowAllAdmissionChecker()` with the real Redis waiting-room checker based on the same `AdmissionChecker` interface. The holds service, routes, and tests do not change.
- Until Phase 6, no user is ever refused for lack of admission. This is a deliberate, documented gap, not a silent one.

## Closed in Phase 6

- The allow-all checker is no longer wired in `server/src/index.ts`. Holds now use `createRedisAdmissionChecker()` backed by the Phase 6 waiting room.
- The `AdmissionChecker` interface gained an optional best-effort `refresh` method for the approved TRF-2 refresh option. This is recorded in `docs/decisions/0024-waiting-room.md`.
- The old statement that holds code and tests do not change is no longer true: only the refresh option touched them; the atomic hold and release rules are unchanged.

## Consequences

- HOLD-6 is honoured by construction: one code path, one interface, covered by a test.
- Phase 4 stays inside its scope; the waiting room remains a Phase 6 deliverable.
- The swap in Phase 6 is a one-line wiring change plus the waiting-room module.
