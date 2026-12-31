# 0039: Append-only payment logs

Status: Accepted
Date: 2026-12-31
Source: Phase 8d pay and tickets, live payment system standards

## Problem

The ledger records money movement: one charge row and one refund row per order. It cannot answer why a payment was cancelled, rejected, duplicated, verified, refunded, or left pending for review. Those are decisions and evidence, not money. We need a complete, tamper-resistant timeline of every payment state change and decision without storing secrets, tokens, payloads, or personal data.

## Decision

### A log table alongside the ledger

`payment_logs` records payment events. `ledger_entries` records money. A row in `ledger_entries` answers "how much money moved"; a row in `payment_logs` answers "what happened, when, who caused it, and what state changed". Both tables are append-only and protected by database triggers copied from the ledger trigger in `0003_phase_5a_orders.sql`. Corrections are new rows; rows are never updated or deleted.

### What is stored

Fixed columns: order id (nullable), `tx_ref`, provider, provider transaction id, event, from and to order status, amount in cents, currency, short reason code, actor type and id, request id, dedupe key, allow-listed metadata, and `created_at`.

Events are restricted by a database CHECK constraint to the approved list: `CHECKOUT_INITIATED`, `CHECKOUT_PROVIDER_ERROR`, `ORDER_CANCELLED_BY_USER`, `ORDER_EXPIRED`, `WEBHOOK_RECEIVED`, `WEBHOOK_SIGNATURE_REJECTED`, `WEBHOOK_DUPLICATE`, `VERIFICATION_ATTEMPTED`, `VERIFICATION_FAILED`, `PAYMENT_CONFIRMED`, `LATE_PAYMENT_HONOURED`, `LATE_PAYMENT_REFUND_QUEUED`, `PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED`, `PAYMENT_NEEDS_REVIEW`, `SHOWTIME_CANCELLED_REFUND_QUEUED`, `REFUND_REQUESTED`, `REFUND_ACCEPTED`, `REFUND_REJECTED`, `REFUND_STUCK`.

Actor type is restricted to `user`, `system`, `provider`, `admin`.

### In-transaction versus best effort

When a state change already runs in a database transaction (order creation, payment confirmation, late honour, refund pending, refund accepted, showtime cancellation), the payment log row is written in the same transaction. If the log write fails, the state change rolls back, so the log and the state can never disagree.

Events that have no transaction (checkout provider failure, user cancellation, expiry, webhook receipt, rejected signature, verification attempt or failure, needs review, refund request/rejection/stuck) are written separately and best effort. A failed write is logged as an error and never fails or delays the payment.

Every row records `request_id` when one exists (for webhooks, the event id or request id), plus actor type and actor id where one exists.

### Allow-list metadata

`metadata` is not free-form. A helper in the payment logs service accepts only these keys: `attempt`, `httpStatus`, `providerStatus`, `providerMessageCode`, `expectedAmountCents`, `receivedAmountCents`, `expectedCurrency`, `receivedCurrency`, `seatCount`, `jobId`, `refundId`. Values are numbers, booleans, or short strings capped at 200 characters. Any other key or value type is dropped and counted in a warning log. Provider messages are never stored as free text; only a short status or code is stored.

Secrets, access/refresh/ticket tokens, the secret hash, full webhook or provider payloads, card data, emails, names, and passwords are never stored in this table and are omitted from the timeline response.

### Dedupe keys

A unique partial index on `dedupe_key` (where it is not null) makes a retried job unable to log the same fact twice, for example `refund-accepted:<orderId>`. Events that legitimately repeat (`WEBHOOK_DUPLICATE`, `VERIFICATION_ATTEMPTED`, refused refund attempts per attempt number) use no key or an attempt-scoped key.

### Indexes

- `(order_id, created_at)` — the admin timeline query and the local `payment-log` script read one order's rows in time order.
- `(provider_tx_id)` — support and incident lookup by the provider's transaction id when an order is unknown or disputed.
- `(created_at)` — time-window scans for review, support, and future reconciliation or alerting jobs.

### Rejected signature throttle

The unauthenticated `WEBHOOK_SIGNATURE_REJECTED` event is throttled with the existing Redis limiter to at most one row per minute per IP. The limiter key uses a short hash of the IP (the existing `hashRateLimitValue` helper); the raw IP is never stored in the log row or the limiter key. If the limiter is unavailable, the rejected request still returns 401 and no log row is written, so a Redis outage cannot be used to flood the table.

### Retention

Rows are never deleted. Real payment systems keep payment records for the period their law or provider requires; Matinee excludes personal data from this table on purpose, so keeping rows for that period is safe. Retention and deletion policy for personal data elsewhere is not built yet (see `docs/LIVE-PROJECT-STANDARDS.md`).

## What is NOT built

- No automated reconciliation job against Flutterwave.
- No alerting on stuck refunds or failed webhooks (events are recorded, alerts are not sent).
- No admin log editing or deletion (blocked by design).
- No automatic purge or retention job.

## Consequences

- Support can answer "what happened to this order" from one ordered timeline without reading raw provider payloads.
- A log failure inside a transaction blocks the money state change; outside a transaction it never blocks payment.
- The admin endpoint `GET /admin/orders/:id/payment-log` returns the timeline newest last; customers receive 403.
- Local inspection uses `npm run payment-log -- --order <orderId>` in `server/`.
