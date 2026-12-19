# 0022: QR ticket verification (Phase 5b)

Status: Accepted
Date: 2026-12-17
Source: Phase 5b tickets (PRD F5 PAY-9, sections 2.1, 4.4, 5 screens 10 and 11, 9.1)

## Problem

PAY-9 requires a signed QR payload, but it does not define token lifetime or whether a refunded ticket should be accepted at the door. A signature alone proves that Matinee issued the token; it does not prove the order is still usable.

## Decision

- Use one compact JWT signed with `jose` HS256 and a separate `TICKET_SIGNING_SECRET`.
- The token claims are `orderId`, `showtimeId`, `seatCount`, `iat`, and `exp`, where `exp` is showtime start plus one day. A screenshotted QR stops working after that expiry; the app can still show the past ticket from stored ticket data.
- `GET /me/tickets?when=upcoming|past` returns only the signed-in user's `paid`, `refund_pending`, or `refunded` tickets, newest order first, with cursor pagination on `(created_at, id)` and a page size of 20. Each ticket has `orderId`, `status`, `film`, `posterUrl`, `cinema`, `screen`, `startsAt`, `seats`, and a fresh token.
- `GET /orders/:id` includes a token only for a `paid` order.
- `POST /admin/tickets/verify` accepts `{token}`, verifies the JWT and expiry, then reads the order again from the primary database. It returns `{valid, reason, film, startsAt, cinema, screen, seats}` and accepts only a `paid` order whose showtime is still `scheduled`. Invalid cases return `valid: false` with reason `INVALID_TOKEN`, `EXPIRED_TOKEN`, `ORDER_NOT_FOUND`, `ORDER_NOT_PAID`, or `SHOWTIME_CANCELLED`.
- A tampered token or wrong secret is rejected before any order lookup. Admin verification never trusts token claims without reloading the order.
- The QR never contains the user ID, email, seat IDs, price, or payment reference.
- The token signing secret is required in production and never exposed to the app.

## Consequences

- A refunded or cancelled-showtime ticket cannot admit someone, even with a correctly signed QR.
- The app can show past and refunded tickets without expiry logic in the QR.
- Admin verification needs a database read, so a stale signed token cannot bypass an order status change.
