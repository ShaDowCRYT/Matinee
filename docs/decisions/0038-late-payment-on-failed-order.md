# 0038: Late payment on a failed order

Date: 2026-12-31
Status: Accepted

## Context
When a customer leaves Checkout after opening Flutterwave (`POST /orders/:id/cancel`), the server marks the `pending_payment` order `failed` and releases the seat holds. Previously, `server/src/modules/payments/paymentApply.ts` ignored any order whose status was not `pending_payment` or `expired` **before** calling `verifyTransaction`. A verified successful payment on a `failed` order was therefore dropped with no booking, no ledger row, and no refund.

## Decision
1. **Verify before ignoring `failed` orders:** `applyVerifiedPayment` now allows `failed` orders through to `provider.verifyTransaction(providerTxId)`.
2. **Refund instead of booking:** If the transaction is verified `successful` and `tx_ref === order.id`, `amountCents === order.totalCents`, and `currency` matches, the server does **not** book seats (the customer already released them and they may have been sold to someone else). In one database transaction it sets the order to `refund_pending`, inserts one `charge` ledger row (`idempotency_ref = <orderId>:charge`, `provider_ref = providerTxId`), logs `LATE_PAYMENT_ON_FAILED_ORDER`, and queues the deterministic refund job `refund-<orderId>`.
3. **`PAYMENT_NEEDS_REVIEW` on mismatch:** If a `failed` order has a verified `successful` transaction whose amount, currency, or `tx_ref` does not match the order, the server does not refund automatically because the true paid amount is unclear. It leaves the order `failed`, writes no ledger row, logs one `PAYMENT_NEEDS_REVIEW` error with the order ID and the two amounts only, marks the webhook event processed, and requires a manual look.
4. **Other statuses:** Non-successful or missing (`404`) transactions on a `failed` order remain ignored; `paid`, `refund_pending`, and `refunded` orders remain idempotent duplicates.

## Consequences
- Customers who cancel while a payment page is open and still complete payment are automatically refunded instead of losing money.
- Mismatched amounts on `failed` orders surface via `PAYMENT_NEEDS_REVIEW` for manual review.
