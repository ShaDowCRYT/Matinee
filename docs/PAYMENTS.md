# Payments (Phase 5a)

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
3. On verified success (pending order): one DB transaction inserts `bookings` rows + one `ledger_entries` charge row (`idempotency_ref=charge:<orderId>`), marks order `paid`.
4. After commit: release holds (owner-checked), invalidate `seatmap:sold:{showtimeId}`.
5. Duplicate webhook/job: no second ledger/booking (DB unique/idempotency + paid-status checks).
6. Amount/currency/tx_ref/status mismatch: mark order `failed`, release holds.
7. Booking unique conflict (`bookings_showtime_seat_unique`): leave order `pending_payment`, log `LATE_OR_CONFLICT` (Phase 5b handles refund rule).

## Ledger rules
- `ledger_entries` is append-only. DB trigger blocks UPDATE/DELETE.
- Charge rows are positive; refund rows are negative (DB checks).
- Corrections are new rows (never mutation).

## Out of scope (Phase 5b / later)
- HOLD-7 expiry cleanup job, PAY-8 late-webhook refund, PAY-9 QR tickets, PAY-10 refunds/cancelled-showtime flow, /me/tickets, admin, checkout rate limits (PAY-12, Phase 6).
