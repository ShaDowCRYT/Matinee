# 0019: Payment webhook pipeline (Phase 5a)

Status: Accepted
Date: 2026-12-14
Source: Phase 5a webhook and worker (PRD F5 PAY-5, PAY-6; decisions D-2, D-7)

## Problem

Flutterwave can deliver the same webhook more than once, and the webhook body alone cannot be trusted for amount or currency. The route must answer quickly, while the worker must verify with Flutterwave and let PostgreSQL decide who owns a seat. Rota's billing webhook is the starting point, but it uses teams, shards, plans, subscriptions, and 500 responses.

## Decision

- The webhook route is `POST /webhooks/flutterwave`, mounted before `express.json` so the raw body is available. It uses Redis rate limiting that fails closed with `503 RATE_LIMIT_UNAVAILABLE`, and `429 RATE_LIMITED` with `Retry-After` when exceeded.
- The route validates the `verif-hash` header with Zod and the provider's constant-time comparison. It validates the raw JSON body with Zod, then lets the payment adapter parse Flutterwave's event shape.
- The event ID is `${eventName}:${providerTxId}:${dedupeStatus}`. It is stored in `webhook_events.event_id`. A unique violation means a duplicate. A processed duplicate is skipped; an unprocessed duplicate is re-enqueued. Store or queue failure returns `503` with a stable code.
- The queued job carries the event ID, order ID, and `tx_ref`. BullMQ uses the event ID as the job ID, so repeated deliveries do not create duplicate jobs.
- The worker ignores an already processed event, reads the provider transaction ID from the safe stored payload, and verifies the transaction by ID with Flutterwave. It retries on provider failure.
- The worker accepts only `successful` transactions whose `tx_ref`, exact amount in cents, and currency match the order. A mismatch marks a `pending_payment` order as `failed` and releases holds.
- A verified order is confirmed in one database transaction: conditional `pending_payment -> paid`, insert all `bookings` rows, and insert one positive `charge` ledger row with `idempotencyRef = ${orderId}:charge`. A booking or ledger unique violation rolls back the whole transaction and leaves the order `pending_payment`.
- After the database transaction commits, the worker releases holds with owner-checked Lua and invalidates `seatmap:sold:{showtimeId}`. Hold-release failures are logged and do not undo the booking. Cache failures fail open.
- PAY-8 late-webhook refunds and HOLD-7 expiry cleanup are not part of this slice. A seat conflict is logged as `LATE_OR_CONFLICT`; no refund is created here.

## Consequences

- PAY-5 and PAY-6 are covered by copied and adapted webhook route tests plus worker tests.
- The app, redirect, and webhook body never decide payment success. Only the verified worker does.
- The database remains the final judge of seat ownership through `bookings_showtime_seat_unique`.
- Actual Flutterwave test-mode proof remains in the later checkout pipeline script and is not covered by these unit tests.
