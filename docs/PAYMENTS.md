# Payments (Phase 5b)

## What this covers
- Checkout creates a pending order and returns a Flutterwave test-mode checkout link.
- Only a verified Flutterwave webhook, processed by a BullMQ worker, can confirm payment.
- The browser return page shows a message only. It never changes order or seat state.

## Money rules (PAY-1, PAY-2)
- All money is whole-number cents (`integer` in code/DB). No decimals or floats.
- The server calculates money; the app only displays server values.
- Formula (multiply first, divide last, round down):
  - `subtotalCents = sum of seat prices`
  - `serviceFeeCents = max(SERVICE_FEE_MIN_CENTS, floor(subtotalCents * SERVICE_FEE_PERCENT / 100))`
  - `totalCents = subtotalCents + serviceFeeCents`
- Defaults: `SERVICE_FEE_PERCENT=8`, `SERVICE_FEE_MIN_CENTS=50` (USD cents).

Worked examples:
- 1 seat at 600 cents: fee `max(50, floor(600*8/100)=48) = 50`, total `650`.
- 8 seats at 1200 cents: subtotal `9600`, fee `floor(9600*8/100)=768`, total `10368`.
- Minimum boundary: subtotal `625` -> fee `floor(50)=50` (min applies); subtotal `700` -> fee `floor(56)=56`.
- Rounding edge: subtotal `1234` -> fee `floor(98.72)=98`, total `1332`.

## Checkout flow (PAY-3, PAY-4, PAY-7)
1. Client calls `POST /orders/checkout` with `Idempotency-Key` and `{showtimeId, seatIds}`.
2. Server validates showtime/seats, blocks sold seats and `ORDER_IN_PROGRESS`.
3. Server checks hold ownership in Redis and refreshes holds with one owner-checked Lua script (all-or-nothing). Missing/foreign hold -> `409 HOLD_EXPIRED` with seat IDs.
4. Server creates `orders` + `order_seats` in one DB transaction (`pending_payment`).
5. Server creates Flutterwave checkout (`tx_ref = orderId`, amount in cents converted only inside payment adapter).
6. Server returns `{orderId, checkoutUrl, totalCents, currency, holdExpiresAt}`.
7. Provider failure: mark order `failed`, release holds (owner-checked), return `502 PAYMENT_PROVIDER_UNAVAILABLE`.

Idempotency: same key + same request replays stored response; same key + different request -> `409 IDEMPOTENCY_KEY_REUSED`.

## Webhook flow (PAY-5, PAY-6, PAY-11)
1. `POST /webhooks/flutterwave` verifies `verif-hash` (constant-time), stores event (`webhook_events.event_id` unique), queues BullMQ job, returns 200 fast.
2. Worker verifies transaction by provider ID with Flutterwave. Accept only when status is successful and `tx_ref`, amount (cents), and currency match the order.
3. On verified success (pending order): one DB transaction inserts `bookings` rows + one `ledger_entries` charge row (`idempotency_ref=<orderId>:charge`), marks order `paid`.
4. After commit: release holds (owner-checked), invalidate `seatmap:sold:{showtimeId}`.
5. Duplicate webhook/job: no second ledger/booking (DB unique/idempotency + paid-status checks).
6. Amount/currency/tx_ref/status mismatch: mark order `failed`, release holds.
7. Booking unique conflict (`bookings_showtime_seat_unique`): mark `refund_pending`, append the charge ledger row, queue one idempotent refund job, and process the refund in the worker (PAY-8).

## Late webhooks and refunds (PAY-8, PAY-10)
- A verified webhook for an `expired` order is honoured only when every seat is still free.
- A verified webhook for a `failed` order (for example after `POST /orders/:id/cancel`) never books seats; if amount, currency, and `tx_ref` match, it moves `failed -> refund_pending` with one `charge` ledger row and queues `refund-<orderId>`. On amount/currency/`tx_ref` mismatch it logs `PAYMENT_NEEDS_REVIEW` for manual review and leaves the order `failed`.
- "Still free" means both no `bookings` row for any seat and no Redis hold owned by another user. A hold owned by the same user is acceptable.
- If all seats are free, the worker inserts the bookings and charge row with `allowedStatus=expired` and marks the order `paid` (`late_honoured`). The database unique constraint is the final judge.
- If any seat is booked, held by another user, or the unique constraint rejects the booking, the worker marks the order `refund_pending`, appends a positive charge ledger row (`idempotency_ref=<orderId>:charge`), and queues a BullMQ refund job with job ID `refund-<orderId>`.
- A retry that finds `refund_pending` re-queues the same refund job. A retry that finds `refunded` does nothing.
- The refund worker calls the Flutterwave TEST refund endpoint through the payment adapter, with the order amount, currency, transaction ID, and reason.
- On a successful provider response, the worker marks the order `refunded` and appends one negative ledger row (`idempotency_ref=<orderId>:refund`, provider reference from Flutterwave).
- On rejection or provider failure, the order stays `refund_pending` and BullMQ retries with exponential backoff; failures stay in the failed list. No refund ledger row is added until the provider accepts the request.
- Provider acceptance means Flutterwave accepted the refund request. Bank settlement may finish later and is outside Matinee.
- After a rejected final attempt, the worker logs `REFUND_STUCK` with the order ID and safe provider message. The order stays `refund_pending`.
- The Phase 5b pipeline proof called the real cancel endpoint, queued job `refund-<orderId>`, ran the real refund worker against Flutterwave TEST mode, moved the order `refund_pending -> refunded`, and appended one charge row plus one negative refund row summing to zero. It accepted with `Transaction refund initiated`; `REFUND_STUCK=no` is recorded in `docs/proofs/phase-5b-refunds-check.txt` and PRD section 12.1.

## Ledger rules
- `ledger_entries` is append-only. DB trigger blocks UPDATE/DELETE.
- Charge rows are positive; refund rows are negative (DB checks).
- Corrections are new rows (never mutation).

## Signed tickets (PAY-9)
- `GET /me/tickets?when=upcoming|past` returns only the signed-in user's `paid`, `refund_pending`, or `refunded` tickets, newest order first, with cursor pagination on `(created_at, id)` and a page size of 20.
- Each ticket has `orderId`, `status`, `film`, `posterUrl`, `cinema`, `screen`, `startsAt`, and `seats`. A fresh `ticketToken` is included only when `status` is `paid`; `refund_pending` and `refunded` tickets omit it.
- The token is an HS256 JWT signed by the server with `TICKET_SIGNING_SECRET`. Claims are `orderId`, `showtimeId`, `seatCount`, `iat`, and `exp`, where `exp` is showtime start plus one day. It has no user, price, or payment data.
- `GET /orders/:id` includes `ticketToken` only when the order status is `paid`.
- `POST /admin/tickets/verify` accepts `{token}`, verifies the signature and expiry, then reads the order from the primary database. It returns `{valid, reason, film, startsAt, cinema, screen, seats}`.
- Invalid tokens, expired tokens, missing orders, non-paid orders, and cancelled showtimes return `valid: false` with reason `INVALID_TOKEN`, `EXPIRED_TOKEN`, `ORDER_NOT_FOUND`, `ORDER_NOT_PAID`, or `SHOWTIME_CANCELLED`. Verification does not trust token claims without loading the order.
- A screenshotted QR stops working after expiry. Admin verification still checks order status and showtime status.
- Production requires `TICKET_SIGNING_SECRET`. The app never receives this secret.

## Showtime cancellation (PAY-10)
- `POST /admin/showtimes/:id/cancel` requires an admin; the role is read from the database on every request.
- In one primary-database transaction: set the showtime `cancelled`, set every paid order on it to `refund_pending`, set every `pending_payment` order on it to `failed`, and return order IDs and seat IDs for follow-up work.
- After commit, the service releases failed-order holds with the owner-checked Lua script and deletes any remaining Redis hold keys for that showtime.
- After commit, the service deletes sold-seat cache entries and the showtime-list cache windows covered by this cancellation, then logs one admin audit line.
- The service queues one `refund-order` job per paid order with reason `showtime_cancelled` and job ID `refund-<orderId>`.
- The refund worker calls the test provider and writes one negative `refund` ledger row (`idempotency_ref=<orderId>:refund`) on acceptance; the order becomes `refunded`.
- Repeating the cancel does not change statuses or write ledger rows, but re-queues jobs for orders still `refund_pending`. Fixed job IDs and the ledger unique constraint stop duplicates.
- A queue failure returns 503 `REFUND_QUEUE_UNAVAILABLE` so an admin can retry. With no payment provider configured, cancellation returns 503 before changing the database.

## Still to build
- Checkout rate limits (PAY-12, Phase 6).
