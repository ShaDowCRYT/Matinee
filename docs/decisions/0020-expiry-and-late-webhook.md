# 0020: Expiry and late-webhook resolution (Phase 5b)

Status: Accepted
Date: 2026-12-17
Source: Phase 5b (PRD F4 HOLD-7, F5 PAY-8, section 4.3/4.6)

## Problem

Pending orders can be abandoned, so holds and order state must expire on their own. A verified payment can arrive after expiry (late webhook). The system must never lose money and must never sell the same seat twice.

## Decision

- A delayed "expire-order" job is queued at checkout, scheduled at `hold_expires_at`, with job id `expire-order:{orderId}` so it is never queued twice.
- A repeatable "expiry-sweep" runs every 60 seconds as a safety net. It finds `pending_payment` orders whose `hold_expires_at < now` (uses the existing status/hold_expires_at index).
- Expiry is a single conditional update: `pending_payment -> expired` only when still `pending_payment` (a racing verified webhook cannot be overwritten). After that, the worker releases the order's holds for that user with the owner-checked release script; missing/expired Redis keys are harmless.
- Late verified payment (order already expired): "seats still free" means BOTH (1) no `bookings` row exists for the seat AND (2) the Redis hold key is either missing or owned by this same user. If all seats are free, the normal booking transaction runs and the order becomes `paid` (LATE_HONOURED). If any seat is booked or held by another user, do NOT book; in one transaction set `refund_pending`, insert a `charge` ledger row (`<orderId>:charge`, idempotency-protected), and queue a refund job (LATE_REFUNDED).
- A booking unique-constraint conflict during payment application takes the same refund path.
- Already `paid`, `refund_pending`, or `refunded` orders are idempotent no-ops.
- The `bookings (showtime_id, seat_id)` unique constraint remains the final judge of seat ownership.

## Consequences

- Expiry is safe under races (conditional update) and safe to retry (idempotent).
- Late payers are never charged without a seat: they get the seat if free, otherwise an automatic refund path.
- Hold ownership is checked both in Redis (no other active holder) and in the database (no booking).
