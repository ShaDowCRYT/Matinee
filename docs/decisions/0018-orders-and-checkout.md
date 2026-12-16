# 0018: Orders and checkout wiring (Phase 5a)

Status: Accepted
Date: 2026-12-14
Source: Phase 5a checkout (PRD F5 PAY-3, PAY-4, PAY-7; decisions D-2, D-6, D-9)

## Problem

Checkout needs an idempotency key, must confirm seat ownership, must refresh owner-checked hold TTLs, and must give failed or cancelled checkouts back their seats. Rota's billing module separates billing, payments, and teams; Matinee has one order per ticket purchase and no teams, plans, proration, or subscriptions.

## Decision

- `POST /orders/checkout` accepts `showtimeId`, `seatIds` (1 to 8, unique), and an `Idempotency-Key` header. The key is scoped to the user and to the canonical request shape, with sorted seat IDs. A completed replay returns the stored response. A different body with the same key returns `409 IDEMPOTENCY_KEY_REUSED`. A concurrent in-progress request returns `409 CHECKOUT_IN_PROGRESS`.
- Checkout checks the showtime, seats, sold seats, and Redis hold owners before creating anything. It creates the order and `order_seats` rows in one database transaction, then refreshes all holds in one owner-checked Lua script. If the refresh is not owner-approved, the order becomes `failed`, the holds are released, and the request returns `409 HOLD_EXPIRED` with the seat IDs no longer held.
- The order ID is the Flutterwave `tx_ref`. The adapter receives whole cents and converts them internally. The redirect URL is `${PUBLIC_API_URL}/payments/return`; that route returns no state change.
- Provider failure marks the order `failed`, releases the holds, deletes the in-progress idempotency row, and returns `503 PAYMENT_PROVIDER_UNAVAILABLE`. A successful checkout stores the response in the idempotency row.
- `POST /orders/:id/cancel` releases holds first with owner-checked Lua, then marks a `pending_payment` order as `failed`. A paid, expired, refund-pending, refunded, or already-failed order is not cancelled again.
- Every payment state change is logged with order ID, user ID, from-state, to-state, reason, and request ID. Hold ownership, refresh, and release outcomes are logged as hold outcomes.

## Consequences

- PAY-3 and PAY-4 are covered by fake-provider service tests; PAY-7 failure and cancel paths are covered by service tests.
- Delayed hold expiry remains HOLD-7 and is not built in this slice. Redis TTL still expires holds on time; no order state is changed by expiry yet.
- The webhook worker is built in the next Phase 5a slice; late-webhook refund rules remain deferred and do not decide success from the redirect.
