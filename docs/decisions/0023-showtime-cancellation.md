# 0023: Admin showtime cancellation (Phase 5b)

Status: Accepted
Date: 2026-12-18
Source: Phase 5b cancellation (PRD F5 PAY-10, sections 2.1, 4.7, 9.1)

## Problem

PAY-10 requires an admin action that cancels a showtime and refunds every paid order on it. It does not say where the operation lives, whether a repeated call is safe, or what happens when the refund queue is unavailable after the database has already changed.

## Decision

- Add an `admin` module. Its repository sets the showtime to `cancelled`, every paid order on it to `refund_pending`, and every `pending_payment` order on it to `failed` in one primary-database transaction; the service only does follow-up work and logs state changes.
- After commit, the service releases failed-order holds with the owner-checked Lua script, deletes any remaining hold keys for that showtime, deletes sold-seat and covered showtime-list cache entries, and queues refund jobs.
- Queue the existing `refund-order` job with reason `showtime_cancelled`, one job per order and job ID `refund-<orderId>`. The existing refund worker writes the negative ledger row with `idempotencyRef = <orderId>:refund` and moves the order to `refunded`.
- Cancelling again safely retries stuck refunds: repeating the cancel changes no statuses and writes no ledger rows, but re-queues jobs for orders still `refund_pending`. BullMQ's fixed job ID and the ledger's unique idempotency reference make the repeat safe.
- A queue failure returns 503 `REFUND_QUEUE_UNAVAILABLE`; a retry re-queues the same jobs. With no payment provider configured, cancellation returns 503 `PAYMENT_PROVIDER_UNAVAILABLE` before changing the database.
- Only paid orders with a provider transaction ID are moved. The webhook worker always sets that ID when it marks an order paid.
- Showtime-list cache invalidation on cancel was implemented here; Phase 6 added explicit coverage and records it under TRF-5.

## Consequences

- Every paid order with a provider transaction ID gets a refund job when its showtime is cancelled, and the showtime status change cannot be separated from the order status change.
- A retry cannot create a second refund or a second ledger row.
- The endpoint is admin-only; the role is read from the primary database on every request.
- Cached showtime lists are invalidated on the first cancellation, so they do not keep showing a cancelled showtime for the cache TTL.
