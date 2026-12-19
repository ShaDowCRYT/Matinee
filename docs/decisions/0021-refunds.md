# 0021: Refund acceptance (Phase 5b)

Status: Accepted
Date: 2026-12-17
Source: Phase 5b refunds (PRD F5 PAY-8, PAY-10, section 4.7)

## Problem

Flutterwave can accept a refund request before the money reaches the customer. Treating the final bank settlement as the only success condition would leave orders stuck forever, because settlement webhooks are outside this phase.

## Decision

- A refund is accepted when the Flutterwave refund endpoint returns its success status for the refund request.
- On acceptance, Matinee writes one append-only negative `refund` ledger row with `idempotencyRef = <orderId>:refund` and moves the order `refund_pending -> refunded`.
- This means the refund request was accepted, not that the customer's bank has received the money. Final settlement is asynchronous and is not tracked in this phase.
- A rejected or unavailable refund stays `refund_pending` and is retried by BullMQ with exponential backoff and a failed list.
- If Flutterwave test mode rejects a refund, the proof records the provider response, prints `REFUND_STUCK` plainly, and PRD section 12.1 is updated with the real message. On 2026-12-18 the real pipeline proof called the admin cancel endpoint, queued job `refund-<orderId>`, ran the refund worker against the real TEST endpoint, accepted with `Transaction refund initiated`, moved the order `refund_pending -> refunded`, appended a negative ledger row, and recorded `REFUND_STUCK=no`.

## Consequences

- Orders do not remain `refund_pending` just because settlement takes days.
- The ledger records money movement once, and corrections would be new rows only.
- Real test-mode behaviour is recorded instead of being faked.
