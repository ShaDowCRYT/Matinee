# Matinee: Product Requirements Document

Mobile Task B, Final Graduation Task. Product Design and Engineering Bootcamp, Dev and Design HQ

| **Field** | **Value** |
|-----------|-----------|
| Product   | Matinee, a cinema ticket booking app |
| Owner     | ShaDowCRYT |
| Status    | v1.0, decisions D-1 to D-10 confirmed by the owner on 7 December 2026 (section 12.3). |
| Source    | Final Graduation Task, Part 2, sections 2.1, 2.2, 2.4 and 2.5 |
| Platform  | React Native (Expo) Android development build, Node.js backend, PostgreSQL, Redis |
| Repo      | `matinee` (decision D-1): one repo with `/app`, `/server`, `/docs`, `/load-tests` |

# 1. Overview

## 1.1 Product summary

Users browse films, see showtimes at cinemas, pick seats on a seat map, pay, and get a QR ticket. Film data comes from The Movie Database (TMDB) through the Matinee server. Cinemas, screens, seats, showtimes, orders, and bookings live in Matinee's own database.

## 1.2 Problem

When a popular film opens for booking, thousands of people try to book the same seats in the same minute. A naive system checks "is the seat free?" and then "mark it sold" as two steps, so two people can buy the same seat. The server also collapses under the surge. Matinee must never sell a seat twice, must stay up under load, and must look and feel like a product from a top company.

## 1.3 Goals

- Ship a polished, accessible, designed-first app: Figma screens, design tokens, a 12+ component library, animations, haptics, and a designed dark mode.
- Prove correctness under concurrency: atomic Redis seat holds plus a database unique constraint, so zero double bookings.
- Prove traffic control: a waiting room, rate limits, caching, and graceful failure under a surge.
- Integrate a third-party API properly: a backend for frontend for TMDB with caching, retries, stale fallback, and one mapping file.
- Take money correctly: server-side fees, idempotency, webhook-only confirmation, seat release on failure, QR tickets, and ledgered refunds.
- Produce evidence an employer can check: tests, a k6 report, docs, a Figma file, a demo video, and the double-booking LinkedIn post.

## 1.4 Success metrics

| **Metric** | **Target** |
|------------|------------|
| k6: 500 virtual users try to hold the same 50 seats at the same moment | Exactly one winner per seat. Zero double bookings in the database. p95 response time and error rate reported. |
| Two holds on one seat at the same instant (automated test, real Redis) | One `201`, one `409`. |
| Insert a second booking for the same (showtime, seat) bypassing Redis (test, real Postgres) | Rejected by the unique constraint. |
| Duplicate payment webhook | Processed once. Second delivery ignored. |
| TMDB down (test with a failing fake) | Users get cached film data. No crash. |
| Only one server file knows TMDB's data shape | Code review plus a test that feeds a renamed field and fails only the mapper test. |
| Component gallery | All 12+ components shown in every state, light and dark. |
| SeatMap with 300+ seats | Scrolls, zooms, and selects smoothly on a mid-range Android phone (screen recording as evidence). |
| Accessibility | Text contrast at least 4.5:1, every control labelled, text scales, touch targets at least 44 by 44. |
| Secrets in app bundle | None. Every `EXPO_PUBLIC_` variable listed and justified. |

## 1.5 Non-goals

- Publishing to Google Play or the App Store, and iOS builds.
- Live payments. Flutterwave runs in test mode only.
- A cinema operator app or web dashboard. Admin actions (cancel a showtime, verify a ticket) are server endpoints called by proof scripts.
- Push notifications. Task B does not require them.
- Customer-initiated cancellation or partial refunds. Refunds happen only when a showtime is cancelled, or in the late-webhook case (section 4.6).
- Concessions, loyalty points, seat-price tiers beyond standard and wheelchair spaces.
- Showing real cinema chains. Cinemas are invented names (decision D-3).

**Production note (required in README):** Apple and Google require their own in-app purchase systems for many digital goods sold inside apps. Cinema tickets are a real-world service used outside the app, so in production Matinee may generally use an outside payment processor such as Flutterwave. The README must explain this in a short section.

# 2. Users and Roles

| **Role** | **Who** | **Can do** |
|----------|---------|------------|
| Guest | Anyone with the app, not signed in | Browse and search films, view film details and showtimes, view seat maps. Cannot hold seats. |
| Customer | Signed-in user | Everything a guest can, plus enter the waiting room, hold seats, check out, view own tickets, log out, log out of all devices. |
| Admin | Seeded staff account (no app UI) | Cancel a showtime (triggers refunds), verify a ticket QR code, trigger a TMDB cache refresh. |

## 2.1 Permission matrix (enforced on the server)

| **Action** | **Guest** | **Customer** | **Admin** |
|------------|-----------|--------------|-----------|
| Browse films, search, view showtimes and seat maps | Yes | Yes | Yes |
| Enter waiting room, hold and release seats | No (401) | Yes | Yes |
| Start checkout, view own orders and tickets | No (401) | Own only | Own only |
| View another user's order or ticket | No | No (404) | No (404) |
| Cancel a showtime, verify a ticket | No | No (403) | Yes |

The admin role is stored on the `users` row. The server never trusts a role sent by the client.

# 3. Functional Requirements

Each requirement has an ID for traceability. "Check" says how you prove it works. Per Rule 4 of the brief, success means the correct record exists in the database (or Redis), and you can show it.

## F1. Authentication and sessions (reused from Rota)

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| AUTH-1 | Email and password sign-up, login, logout. argon2id password hash. | Row in `users`. Only the hash is stored. |
| AUTH-2 | Access token 15 minutes (jose HS256). Refresh token rotated on every use. A reused refresh token gets 401 and revokes its family. | Copied Rota tests pass in Matinee. |
| AUTH-3 | Log out of all devices. | Test: second device fails to refresh. |
| AUTH-4 | Tokens stored in the app with expo-secure-store only. Single-flight token refresh in the app. | Code review. Copied app tests pass. |
| AUTH-5 | Rate limit sign-up and login per IP and per email with Redis. Fails closed. | Test: the Nth request returns 429. |
| AUTH-6 | Google sign-in (decision D-4: only if copying Rota's module is cheap). | Login works on the dev build. |
| AUTH-7 | Server-side sign-up password policy: NFKC normalisation, 10 to 128 characters, common-password blocklist, no email local part (4+ chars) or "matinee", no repetitive or straight-run-only passwords, plus Have I Been Pwned k-anonymity breach check that fails open. Weak sign-up returns 400 `WEAK_PASSWORD` with `details.reasons`. Login keeps accepting existing weak passwords and uses a dummy argon2 verify for unknown emails so response timing matches. | Tests cover every reason alone and combined, 9/10/128/129 boundaries, NFKC, injected breach fetch (found, not found, timeout, HTTP 500, padding), login with an old weak password, the dummy verify path, and the `WEAK_PASSWORD` body shape. App tests cover reason copy and priority. |

## F2. TMDB backend for frontend

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| API-1 | The app never calls the TMDB API. All TMDB API calls go through the Matinee server. The TMDB credential lives only in server environment variables. | Search of the app bundle and `app/` source finds no TMDB API host or key. |
| API-2 | Only one file, `server/src/providers/tmdb/mapper.ts`, knows TMDB's response shape. Everything else uses Matinee's own types (`Movie`, `MovieSummary`, `CastMember`, `Genre`). | Code review. A mapper test with a renamed field fails only in the mapper test. |
| API-3 | Cache TMDB responses in Redis using cache-aside with a TTL on every key. Starting TTLs (documented and justified in `docs/decisions`): film details 24 hours, credits 24 hours, genres 7 days, now playing 6 hours, upcoming 6 hours, search 1 hour. | Test with fake Redis: second call does not hit the fake TMDB client. |
| API-4 | Retry TMDB failures (timeouts, 5xx, 429) with exponential backoff and a cap. Respect `Retry-After` on 429. Never retry 4xx other than 429. | Test with a fake client that fails twice then succeeds. |
| API-5 | Serve stale data when TMDB is down. Each cached item also keeps a longer-lived stale copy. When the fresh copy expired and TMDB fails, return the stale copy with a `stale: true` flag. If nothing is cached, return a clear 503 the app maps to a designed error state. | Test: TMDB fake fails, stale copy is returned. |
| API-6 | Follow TMDB's terms, including attribution: TMDB logo and the required notice on the About screen. Check the current wording on TMDB's site. | Screenshot of the About screen. |
| API-7 | Image URLs: the server builds full poster and backdrop URLs (choosing sizes) and returns them. The app loads images from TMDB's public image CDN, which needs no key. Record this in a decision record as the one allowed direct request, and why it is safe. | Decision record exists. No key in any image URL. |
| API-8 | Films that have showtimes are also stored in a local `movies` table (title, poster path, runtime, rating) so tickets and orders still show the film when TMDB and the cache are both down. | Row in `movies` for every film with a showtime. |
| API-9 (Stretch) | Second API: currency conversion to show prices in the user's currency. | Optional. |

## F3. Cinemas, showtimes, and seat maps

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| SHOW-1 | Seed invented cinemas in Lagos, each with screens (auditoriums). At least one screen has 300+ seats. Each seat has a row label, number, grid position, and type: `standard` or `wheelchair`. Layouts may include aisles and gaps. | Seed script output and row counts. |
| SHOW-2 | Seed showtimes for current TMDB "now playing" films over the next 7 days, with a price in cents per showtime. | Rows in `showtimes`. |
| SHOW-3 | GET showtimes by film (grouped by date and cinema) and by cinema. | Endpoint test. |
| SHOW-4 | GET seat map: static layout (cached long) plus live availability per seat: `available`, `held`, `held_by_you`, `sold`. | Endpoint test with one held and one sold seat. |
| SHOW-5 | Availability is near real time by polling every 3 seconds while the seat screen is open (decision D-5). The availability response is cheap: cached sold-seat list plus one Redis `MGET` of the showtime's hold keys. | Load test shows the endpoint holds up under polling. |

Phase 3 checklist: SHOW-1 to SHOW-3 are built in Phase 3. The Phase 3 seat-map endpoint returns the showtime summary and the physical layout only. SHOW-4 and SHOW-5 (live per-seat availability and polling) move to Phase 4.

## F4. Seat holds and double-booking safety

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| HOLD-1 | Holding a seat is one atomic Redis command: `SET hold:{showtimeId}:{seatId} {userId} NX EX 600`. Only one user can win. The hold expires on its own after 10 minutes. | Test with real Redis: two concurrent holds, one `201`, one `409`. |
| HOLD-2 | Releasing a seat deletes the key only if the caller owns it (compare-and-delete in one Lua script). | Test: user B cannot release user A's hold. |
| HOLD-3 | A user may hold at most 8 seats per showtime. Enforced on the server. | Test: ninth hold returns 409 with a clear code. |
| HOLD-4 | A seat already sold (row in `bookings`) cannot be held. | Test. |
| HOLD-5 | Database safety net: unique constraint on `bookings (showtime_id, seat_id)`. Even a bug in Redis logic cannot create a double booking. | Test with real Postgres: second insert fails with the unique violation (real `error.cause` shape). |
| HOLD-6 | Holding requires an active waiting-room admission for that showtime (F6). | Test: hold without admission returns 403 with code `NOT_ADMITTED`. |
| HOLD-7 | (Phase 5) Background job "hold expiry cleanup": marks `pending_payment` orders past `hold_expires_at` as `expired` and removes any leftover hold keys they own. Runs as a delayed job per order plus a repeatable sweep. | Test with a fake clock. |

Phase 4 checklist: HOLD-1 to HOLD-6 are built in Phase 4, together with SHOW-4 and SHOW-5. HOLD-7 (hold expiry cleanup) moves to Phase 5, because it marks `pending_payment` orders and the `orders` table is created in Phase 5. Until then, the Redis hold keys expire on their own through their 10-minute TTL.

## F5. Checkout, payment, tickets, refunds

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| PAY-1 | Prices are stored in minor units (cents) as integers. Currency USD in test mode (decision D-2). | Schema review. No float column for money. |
| PAY-2 | The server calculates subtotal, service fee, and total (section 4.2). The app only displays them. | Unit tests for the fee function. |
| PAY-3 | Checkout requires an `Idempotency-Key` header. A repeated key returns the stored result and creates no second order or payment link. | Test. |
| PAY-4 | Checkout confirms the user still owns every seat's hold, creates an order in `pending_payment`, resets each hold to a fresh 10-minute TTL (owner-checked Lua), and returns a Flutterwave hosted checkout link. | Test with fake payment adapter. |
| PAY-5 | A booking is confirmed only by a verified webhook processed in a background job. The redirect back to the app never confirms anything. | Test: redirect alone leaves order `pending_payment`. |
| PAY-6 | Webhook route: compare `verif-hash` in constant time, reject a bad one, store the event ID (unique), skip a duplicate, queue a job, return 200 fast. The worker verifies the transaction by ID with Flutterwave, checks amount and currency, then applies it. | Copied Rota webhook tests pass. |
| PAY-7 | If payment fails or the user abandons checkout (cancel button, or the hold expires), the held seats are released and the order becomes `failed` or `expired`. | Tests for both paths. |
| PAY-8 | Late webhook (payment verified after the hold expired): follow section 4.6. | Test for both outcomes. |
| PAY-9 | After a paid order, the ticket screen shows a QR code. The QR payload is a signed token (jose, separate `TICKET_SIGNING_SECRET`) with `orderId`, `showtimeId`, `seatCount`, `iat`, and `exp = showtime start plus one day`. Admin endpoint verifies signature and expiry, reloads the order, and returns `{valid, reason, film, startsAt, cinema, screen, seats}`. | Tests: tampered, wrong-secret, expired, non-paid, and cancelled-showtime cases rejected; valid case returns prompt shape. |
| PAY-10 | Admin cancels a showtime: status becomes `cancelled`, every paid order on it becomes `refund_pending`, and a refund job per order calls the provider refund. Each refund is a new ledger row. | Test with fake adapter. Ledger rows shown. |
| PAY-11 | Ledger is append-only (database trigger blocks UPDATE and DELETE, copied from Rota). Every charge and refund is a row. Corrections are new rows. | Test: UPDATE on `ledger_entries` fails. |
| PAY-12 | Rate limit checkout per user and per IP. | Test: Nth request returns 429. |

## F6. Traffic management

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| TRF-1 | Waiting room. A user must enter a showtime before holding seats. If active users on that showtime are below the limit, they are admitted at once. Otherwise they join a queue (Redis sorted set by join time) and are admitted at a fixed rate. | Test: limit 2, third user is queued with position 1. |
| TRF-2 | The app shows queue position and an estimated wait, polling every 3 seconds. Admission lasts a fixed window (default 10 minutes, refreshed while the user is active on the seat screen). | Demo on device. |
| TRF-3 | Waiting-room limits are configuration, not code: `WAITING_ROOM_ACTIVE_LIMIT`, `WAITING_ROOM_ADMIT_PER_SECOND`, `WAITING_ROOM_ADMISSION_SECONDS`. | Config review. |
| TRF-4 | Rate limits per user and per IP on: seat hold, seat release, checkout, search, waiting-room enter, login, sign-up. Redis-based. Return 429 with `Retry-After`. | Tests. |
| TRF-5 | Caching: TMDB data (F2), seat layouts (long TTL, static), showtime lists (5 minutes, invalidated on cancel), sold-seat list per showtime (2 seconds, invalidated on booking). | Tests. |
| TRF-6 | Graceful failure: when the server is overloaded it returns 503 with `Retry-After` (an in-flight request guard). The app maps 429 and 503 to a designed "Busy right now" state with a retry button, never a crash or blank screen. | Test for the guard. Screenshot of the state. |
| TRF-7 | Redis down: holds and checkout fail closed with a clear 503 and message. The database unique constraint still prevents double booking. TMDB cache reads fail open (go to TMDB or stale copy). Document in TRAFFIC.md. | Test with a broken Redis client. |
| TRF-8 | k6 load test: 500 virtual users try to hold the same 50 seats at the same moment (section 9.2). Report proves zero double bookings, with response times and error rates. | `load-tests/` scripts plus `load-tests/REPORT.md`. |

## F7. UI design and aesthetics

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| UI-1 | Every screen in section 5 is designed in Figma, light and dark, including loading, empty, and error states, before it is built. | Figma link. |
| UI-2 | Design tokens defined in Figma (variables) and in code (`app/src/theme/tokens.ts`): color palette (light and dark), typography scale, spacing scale (multiples of 4), radii, shadows/elevation, motion durations. No raw color, spacing, or font-size values outside the tokens file. | Lint rule or search shows no hex colors or raw numbers in components. |
| UI-3 | App study: 5 well-made apps, a screenshot of what works and one line on why. Lives in `docs/DESIGN.md`. | Doc exists. |
| UI-4 | Reanimated animations: screen transitions, seat selection, booking confirmation. | Screen recording. |
| UI-5 | Haptics on seat select/deselect, hold rejected, and payment confirmed. | Demo. |
| UI-6 | Skeleton loaders for content (not spinners). Designed empty and error states everywhere. | Screenshots. |
| UI-7 | Designed dark mode (its own palette, not inverted). Follows the system setting. | Screenshots. |
| UI-8 | Images load progressively with placeholders and are cached (expo-image). | Demo. |
| UI-9 | Lists scroll smoothly at volume (FlashList). Layouts work on a small (360 dp wide) and a large phone. | Screenshots on two sizes. |
| UI-10 | Accessibility: contrast at least 4.5:1 (checked for both themes), labels on every button and image, text scales with the system font size, touch targets at least 44 by 44. | Contrast table in `docs/DESIGN.md`. Screen reader demo. |

## F8. Component library

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| CMP-1 | At least 12 components in `app/src/components/`: Button (variants and loading state), Text (typography scale), Card, MovieCard, Input, Chip, Badge, BottomSheet, Skeleton, Toast, EmptyState, SeatMap. | Files exist. |
| CMP-2 | Each component uses only design tokens. | Lint/search. |
| CMP-3 | Each component's variants, states, and props are documented in `docs/COMPONENTS.md`. | Doc. |
| CMP-4 | Hidden component gallery screen showing every component in every state, with a light/dark toggle. Opened by long-pressing the app version on the About screen. | Screen recording. |
| CMP-5 | SeatMap handles 300+ seats smoothly with states: available, selected, held, sold, wheelchair. Supports pinch-zoom and pan. Each seat has an accessibility label (for example "Row F, seat 7, wheelchair space, available"). | Recording on a real phone. |
| CMP-6 (Stretch) | Publish one component as an npm package with its own README. | Optional. |

## F9. Observability

| **ID** | **Requirement** | **Check** |
|--------|-----------------|-----------|
| OBS-1 | Log every request with request ID, user ID, route, response time, and result (copied from Rota). | Log sample. |
| OBS-2 | Log every job attempt, every hold attempt outcome (won, lost, limit, not admitted), and every payment state change. | Log sample. |
| OBS-3 | Sentry on server and app. | Test event visible in Sentry. |
| OBS-4 | You can answer "what happened to this user's booking at 3:14pm?" from logs, the append-only `payment_logs` timeline, and the database. | Walkthrough in `docs/TRAFFIC.md`, `GET /admin/orders/:id/payment-log`, and timelines in `docs/proofs/payment-log-check.txt`. |
| OBS-5 | Short write-up of what the logs showed during the load test. | Section in `load-tests/REPORT.md`. |

# 4. Booking and Payment Detail

## 4.1 Prices

- Each showtime has `price_cents` (integer). Wheelchair spaces cost the same as standard seats.
- Seeded prices sit between 600 and 1200 cents (decision D-2).

## 4.2 Service fee (decision D-6)

- `subtotal = sum of seat prices`
- `serviceFee = max(50, floor(subtotal Ã— 8 Ã· 100))`
- `total = subtotal + serviceFee`
- Whole numbers only. Multiply first, divide last, round down. Fee settings live in config, not inline in code.
- Required unit tests: 1 seat, 8 seats, minimum fee kicks in, large subtotal, rounding edge (result ends in .99 before floor).

## 4.3 Order states

```
pending_payment â”€â”€(verified webhook, seats still free)â”€â”€â–º paid â”€â”€(showtime cancelled)â”€â”€â–º refund_pending â”€â”€â–º refunded
      â”‚                                                                                   â–²
      â”œâ”€â”€(payment failed / user cancels)â”€â”€â–º failed                                         â”‚
      â””â”€â”€(hold expired)â”€â”€â–º expired â”€â”€(late verified webhook, seat taken)â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                              â””â”€â”€(late verified webhook, seats free)â”€â”€â–º paid
```

Every state change is logged. Money movement (charge, refund) is also a ledger row.

## 4.4 Payment flow

1. The user is admitted (F6), holds seats (F4), and taps "Continue".
2. App calls `POST /orders/checkout` with `showtimeId`, `seatIds`, and an `Idempotency-Key` header.
3. Server checks ownership of every hold, calculates the total, creates the order (`pending_payment`) and `order_seats` rows, refreshes the holds to 10 minutes, queues a delayed expiry job, and asks the Flutterwave adapter for a hosted checkout link.
4. App opens the link in an in-app browser (expo-web-browser), then shows "Confirming your payment" and polls `GET /orders/:id` from the primary database.
5. Flutterwave sends the webhook. The route verifies `verif-hash`, stores the event, queues a job, returns 200.
6. The worker verifies the transaction by ID with Flutterwave, checks amount and currency against the order, then in one database transaction inserts `bookings` rows and a `charge` ledger row and marks the order `paid`. Then it deletes the hold keys and invalidates the sold-seat cache.
7. App sees `paid` and shows the ticket with its QR code (confirmation animation and haptic).

## 4.5 Abandon and failure

- User taps "Cancel" in checkout: `POST /orders/:id/cancel` marks the order `failed` and releases holds (owner-checked).
- Failed payment webhook: the worker marks the order `failed` and releases holds.
- User does nothing: the delayed job marks it `expired` at `hold_expires_at`. The Redis keys expire on their own anyway.

## 4.6 Late webhook rule (decision D-7)

A verified successful payment for an order that is already `expired`:

1. The worker tries the same booking transaction as step 6.
2. If it succeeds (nobody took the seats), the order becomes `paid`. The user keeps their seats.
3. If the unique constraint rejects it (someone else bought a seat), the transaction rolls back, the order becomes `refund_pending`, a `charge` ledger row records the money received, and a refund job runs. On success, a `refund` ledger row is added and the order becomes `refunded`.
4. The user never loses money, and the database stays the final judge of who owns a seat.

Interview question 5 ("user pays, webhook arrives 20 minutes later") is answered by this section.

## 4.7 Refunds

- Refunds run only in background jobs with exponential backoff, through the payment adapter.
- Each refund is a new `refund` ledger row with a negative amount, referencing the original charge.
- Risk: Flutterwave test mode may not support every refund path. If not, the adapter records the provider response and the README states what changes in production (section 12.1).

# 5. Screens (design all in Figma first)

| **#** | **Screen** | **Key content and states** |
|-------|-----------|----------------------------|
| 1 | Sign in / Sign up | Email, password, errors, loading, Google button (if D-4 yes) |
| 2 | Home | Now playing rail, coming soon rail, skeletons, stale-data banner, error state |
| 3 | Search | Search input, results list, empty, no results, rate-limited |
| 4 | Film detail | Backdrop, poster, rating, runtime, genres, overview, cast, "Get tickets" |
| 5 | Showtimes | Date chips (7 days), cinemas with time chips, sold-out and cancelled badges, empty |
| 6 | Waiting room | Queue position, estimated wait, animated progress, "You're in" transition |
| 7 | Seat selection | SeatMap with legend, zoom, selected seats summary in a bottom sheet, hold timer, seat-taken toast |
| 8 | Checkout summary | Seats, subtotal, service fee, total, pay button, hold timer, cancel |
| 9 | Confirming payment | Waiting state, then success or failure |
| 10 | Ticket | QR code, film, cinema, screen, seats, time, order status |
| 11 | My tickets | Upcoming and past, refunded badge, empty |
| 12 | Account / About | Profile, log out, log out of all devices, TMDB attribution, version (long-press opens gallery) |
| 13 | Busy / offline / error | Shared designed states with retry |
| 14 | Component gallery | Every component, every state, theme toggle |

# 6. Backend System Design Standard (Task B)

| **Area** | **Requirement for Matinee** |
|----------|-----------------------------|
| Connection pooling | Neon pooled connection string in production, `pg` Pool with an explicit size. Justify the number in a decision record (start from Rota decision 0003 and 0033). |
| Replication | Copy Rota's read/write routing (`DATABASE_READ_URL`) and read-your-own-writes (Redis key `ryow:<userId>`, 5 seconds, fail to primary). Order status and ticket reads always use the primary. |
| Sharding | `SHARDING.md` plan only, no simulation: which tables you would shard (orders, order_seats, bookings, ledger), shard key options (showtime_id versus cinema_id versus user_id), the hot-shard risk of one blockbuster showtime, and the mitigation (holds live in Redis, waiting room caps write rate, very large showtimes can get a dedicated shard). |
| Caching | Section F6 TRF-5 and F2 API-3. Never cache: hold keys (they are the source of truth), orders, payment status, ledger, webhook events, idempotency records, waiting-room admissions. |
| Rate limiting | Redis, per user and per IP, fail closed (Rota decision 0013). Covers F6 TRF-4. |
| Background jobs | BullMQ with exponential backoff and a failed list: webhook processing, hold expiry cleanup, refunds, TMDB cache warm (optional). |
| Idempotency | `Idempotency-Key` on checkout. Webhook event IDs stored and duplicates skipped. |
| Observability | F9. |
| Load testing | k6 in `load-tests/`. Section 9.2. |
| Security | Zod on every body, query, and param. No secrets in repo or app. `.env.example` lists names only. |

# 7. Technical Stack

| **Layer** | **Choice** |
|-----------|-----------|
| Mobile | Expo SDK 58, expo-router, EAS Android development build. TanStack Query (server state), Zustand (client state), expo-secure-store, FlashList, react-native-reanimated, react-native-gesture-handler, expo-haptics, expo-image, expo-web-browser, react-native-svg plus react-native-qrcode-svg, expo-font, @sentry/react-native. |
| Backend | Node.js LTS, Express 5, TypeScript strict, Zod, Drizzle ORM with `pg`, jose, @node-rs/argon2. |
| Cache, limits, holds, queue | Redis via ioredis. BullMQ. Local: Redis in Docker on port 6390. Deployed: Upstash (TLS, `rediss://`). |
| Database | PostgreSQL. Local: Docker on port 5440. Deployed: a separate Neon database for Matinee (Frankfurt), pooled string with `sslmode=verify-full&channel_binding=require`. |
| Payments | Flutterwave test mode, hosted checkout, USD, one adapter in `server/src/providers/payments` (copied from Rota). |
| Film data | TMDB API through `server/src/providers/tmdb`. |
| Hosting | Render free plan, Frankfurt, `TRUST_PROXY_HOPS=2`. |
| Tooling | Vitest, ESLint, k6, Sentry, GitHub Actions (server and app jobs), `scripts/verify.mjs`. |
| Design | Figma (screens, variables for tokens, component set mirroring the code library). |

# 8. Data Model (High Level)

No sharding simulation, so all tables live in one database.

| **Entity** | **Key fields** | **Notes** |
|------------|----------------|-----------|
| users | id, email, password_hash, role, created_at | Email unique. Role: customer or admin. |
| refresh_tokens | id, user_id, family_id, token_hash, used_at, revoked_at | Copied from Rota. |
| idempotency_keys | key, user_id, request_hash, response, created_at | Unique (user_id, key). |
| movies | id, tmdb_id, title, poster_url, backdrop_url, runtime_minutes, rating, synced_at | Local snapshot of films with showtimes. Full image URLs built by the TMDB mapper. tmdb_id unique. |
| cinemas | id, name, area, address | Invented Lagos cinemas. |
| screens | id, cinema_id, name, rows, cols | One auditorium. |
| seats | id, screen_id, row_label, seat_number, grid_row, grid_col, type | Type: standard or wheelchair. Unique (screen_id, row_label, seat_number). |
| showtimes | id, movie_id, screen_id, starts_at, price_cents, currency, status | Status: scheduled or cancelled. Index (movie_id, starts_at). |
| orders | id, user_id, showtime_id, status, subtotal_cents, service_fee_cents, total_cents, currency, provider_ref, hold_expires_at, created_at, updated_at | Status per section 4.3. Index (user_id, created_at DESC). |
| order_seats | order_id, seat_id | Seats requested in the order. |
| bookings | id, order_id, showtime_id, seat_id, user_id, created_at | **Unique (showtime_id, seat_id)**: the double-booking safety net. |
| ledger_entries | id, order_id, type, amount_cents, currency, provider_ref, created_at | Type: charge or refund. Append-only via database trigger. |
| webhook_events | event_id, provider, payload, received_at, processed_at | Unique event_id. |

**Bookings foreign-key note:** `bookings.order_id` is `NOT NULL` but has no foreign key to `orders` in Phase 4, because the `orders` table is created in Phase 5. The FK to `orders` is added in Phase 5 when that table exists. The `showtime_id` and `seat_id` foreign keys and the unique constraint on `(showtime_id, seat_id)` are present now and are what protect against double booking.

**Redis keys (not tables):** `hold:{showtimeId}:{seatId}` â†’ userId (TTL 600 s). `wr:active:{showtimeId}` and `wr:queue:{showtimeId}` (sorted sets). `ryow:{userId}`. `tmdb:*` (fresh and stale copies). `seatmap:layout:{screenId}`, `seatmap:sold:{showtimeId}`. Rate-limit keys.

# 9. API Surface and Testing

## 9.1 Endpoints (high level)

| **Area** | **Endpoints** |
|----------|---------------|
| Auth | POST /auth/signup, /auth/login, /auth/refresh, /auth/logout, /auth/logout-all, GET /me, (/auth/google if D-4) |
| Films (TMDB BFF) | GET /movies/now-playing, /movies/upcoming, /movies/search?q=, /movies/:id |
| Showtimes | GET /movies/:id/showtimes?from=&days=, GET /cinemas, GET /cinemas/:id/showtimes |
| Seat map | GET /showtimes/:id/seat-map (showtime summary + physical layout; availability added in Phase 4), GET /showtimes/:id/availability (live; Phase 4) |
| Waiting room | POST /showtimes/:id/waiting-room/enter, GET /showtimes/:id/waiting-room/status |
| Holds | POST /showtimes/:id/holds (seatId), DELETE /showtimes/:id/holds/:seatId |
| Orders | POST /orders/checkout, GET /orders/:id (paid orders include `ticketToken`), POST /orders/:id/cancel, GET /me/tickets?when=upcoming\|past&cursor= |
| Webhooks | POST /webhooks/flutterwave |
| Admin | POST /admin/showtimes/:id/cancel, POST /admin/tickets/verify (`{token}`), GET /admin/orders/:id/payment-log |
| Health | GET /health |

Every endpoint validates input with Zod and returns consistent error codes: 400, 401, 403, 404, 409, 429, 503. Error bodies carry a stable `code` (for example `SEAT_TAKEN`, `HOLD_LIMIT`, `NOT_ADMITTED`, `HOLD_EXPIRED`) that the app maps to friendly messages.

## 9.2 Load test (k6)

- Setup script creates 500 test users and logs them in before the test (tokens prepared outside the measured window), and creates one showtime with 50 seats in play.
- Waiting room for this test: either set `WAITING_ROOM_ACTIVE_LIMIT` to 500, or run the scenario as two parts (admission then holds) and report both. Decide in the Phase 9 decision record. The per-user hold limit does not block this test because each virtual user is a different user.
- Scenario: 500 virtual users all fire `POST /holds` for seats among the same 50 at the same moment (k6 `per-vu-iterations`, one iteration each, synchronized start).
- Expected: exactly 50 `201` responses, the rest `409 SEAT_TAKEN`. A `409` is expected behavior, not an error. Errors are 5xx, timeouts, and unexpected codes.
- After the run, a proof script checks Redis (each of the 50 keys has exactly one owner) and Postgres (`SELECT showtime_id, seat_id, count(*) FROM bookings GROUP BY 1, 2 HAVING count(*) > 1` returns zero rows after a follow-up booking scenario).
- Report: p50, p95, p99 response times, error rate, holds won versus lost, and what the logs showed.
- Run the full 500-user test against local Docker (Postgres 5440, Redis 6390, API 3100). Run a smaller smoke run against Render, and explain the difference (decision D-8).

## 9.3 Tests that must exist

- Concurrent hold test (real Redis): one winner.
- Unique constraint test (real Postgres, real `error.cause` shape).
- Compare-and-delete release test.
- Hold limit, not-admitted, and seat-sold tests.
- Service fee unit tests (section 4.2).
- Checkout idempotency test.
- Webhook tests: bad signature rejected, duplicate ignored, amount mismatch rejected.
- Late webhook tests: seats free gives `paid`. Seat taken gives `refund_pending` then `refunded`.
- Showtime cancel refund test, with ledger rows.
- Ledger append-only trigger test.
- TMDB tests: cache hit, retry with backoff, stale fallback, mapper isolation.
- Waiting room tests: admit under limit, queue over limit, position, admission rate.
- Graceful overload guard test.
- All tests pass with no `.env` file. Real-database proofs only for money, auth, idempotency, and concurrency.

# 10. Deliverables

| **Deliverable** | **Done when** |
|-----------------|---------------|
| Public GitHub repo | `/app`, `/server`, `/docs`, `/load-tests`. Conventional Commits. Feature branches and merged PRs with descriptions and screenshots. |
| Android development build link | Installs and runs. |
| Deployed backend | Public Render URL. Env vars set on the server only. |
| Figma file link | Tokens (variables), all screens light and dark, component set. |
| Docs | README, ARCHITECTURE.md, TRAFFIC.md, SHARDING.md, COMPONENTS.md, DESIGN.md, LEARNING-LOG.md, decision records in `docs/decisions/`. |
| Load test | Scripts and `load-tests/REPORT.md`. |
| 3-minute demo video | UI, seat map, a booking, and the load test result. |
| LinkedIn post | The double-booking problem and how you solved it. |
| Part 2 extras | Case study on portfolio, 30 booking/ticketing/consumer companies in the tracker, CV and LinkedIn bullet with numbers. |

README top section: one-line description, app GIF, download link, demo video link. Also: the app-store billing note (section 1.5), the TMDB attribution, and the `EXPO_PUBLIC_` variable list with why each is safe.

# 11. Build Phases

| **Phase** | **Scope** | **Exit check** |
|-----------|-----------|----------------|
| 0. Foundations | Repo, process files copied from Rota, Docker (5440, 6390), server skeleton on 3100, Neon database, Sentry, CI, Expo app shell | Health check works. `verify.mjs` passes. CI green. |
| D. Design (owner, alongside 1 to 6) | App study, tokens, all screens in Figma, light and dark | Figma link with every screen in section 5 |
| 1. Platform | Copy auth, rate limiter, errors, logging, pool, read/write routing. Users with role. | Copied tests pass in Matinee. |
| 2. TMDB BFF | F2 | TMDB tests pass. |
| 3. Catalogue | F3, seeds (300+ seat screen) | Seat map endpoint returns the layout with 300+ seats; showtime endpoints work. |
| 4. Holds | F4 HOLD-1 to HOLD-6, plus SHOW-4 and SHOW-5 (live seat availability and polling). HOLD-7 (hold expiry cleanup) is deferred to Phase 5. | Concurrency and constraint tests pass. Live availability merges sold, held, and own holds. |
| 5. Payments | F5, plus HOLD-7 (hold expiry cleanup of `pending_payment` orders) | Webhook, late-webhook, refund, and ledger tests pass. End-to-end test payment on the phone. |
| 6. Traffic | F6 (waiting room, rate limits, overload guard, cache rules) | Waiting room tests pass. |
| 7. Design system in code | Tokens in code, 12+ components, gallery, COMPONENTS.md | Gallery recording. |
| 8. Screens and polish | Section 5 screens, F7 | Full booking on the phone. Accessibility checks. |
| 9. Load test | F6 TRF-8, F9 OBS-5 | REPORT.md with zero double bookings. |
| 10. Release | Render deploy, EAS build, docs, demo video, post, case study | Every deliverable has a link. |

Throughout: a LEARNING-LOG.md entry after each AI-assisted feature (explain-back rule), and LinkedIn posts at least twice a week during the build.

# 12. Risks, Assumptions, and Open Questions

## 12.1 Risks

| **Risk** | **Mitigation** |
|----------|----------------|
| 500-VU test on Render's free plan measures Render, not the design | Full test on local Docker. Smaller smoke run on Render. Explain both. |
| Upstash free-tier command limits run out during load tests | Load tests use local Redis only. Check current Upstash limits before deploying. |
| Flutterwave test-mode refunds behave differently from live | Adapter records the provider response. The Phase 5b real pipeline proof called the admin cancel endpoint, ran the real refund worker against Flutterwave TEST mode, recorded `Transaction refund initiated`, moved the order `refund_pending -> refunded`, appended a negative ledger row, and recorded `REFUND_STUCK=no` in `docs/proofs/phase-5b-refunds-check.txt`. Production still needs a live-mode check. |
| Waiting room and rate limits block the k6 test | Separate test users. Test-specific waiting-room config decided in Phase 9. Check limiter ordering (Rota lesson). |
| SeatMap is slow with 300+ seats | Memoized seat components, Reanimated transforms for zoom and pan, measured on a real phone. |
| UI quality is judged harshly | Figma first. Tokens enforced by lint. Gallery screen. Review screens against Figma before merging. |
| Scope is large and the deadline is unknown | Follow phases. Stretch items last. |

## 12.2 Assumptions

- Guests can browse. Holding seats needs an account.
- One order covers one showtime. Maximum 8 seats per order.
- Showtimes are seeded. There is no operator UI for creating them.
- Refunds happen only for cancelled showtimes and the late-webhook case.

## 12.3 Confirmed decisions (7 December 2026)

| **ID** | **Decision** | **Confirmed choice** | **First used in** |
|--------|--------------|----------------------|---------------|
| D-1 | Repo name and layout | `matinee`, one repo with `/app` and `/server` | Phase 0 |
| D-2 | Currency and price range | USD cents (Flutterwave test account works in USD). Seeded prices 600 to 1200 cents. README notes NGN/kobo for production. | Phase 3 |
| D-3 | Cinemas | Invented names set in Lagos, no real chain branding | Phase 3 |
| D-4 | Google sign-in | Include only if Rota's module copies across with little work. Otherwise email and password only. | Phase 1 |
| D-5 | Live seat updates | Polling every 3 seconds against a cheap cached availability endpoint | Phase 4 |
| D-6 | Service fee | `max(50, floor(subtotal Ã— 8 Ã· 100))` cents, settings in config | Phase 5 |
| D-7 | Late webhook | Book if seats are still free, otherwise automatic refund (section 4.6) | Phase 5 |
| D-8 | Load test target | Full test local, smoke run on Render | Phase 9 |
| D-9 | BottomSheet | Build our own on Reanimated and Gesture Handler (no bottom-sheet library) | Phase 7 |
| D-10 | Waiting room mechanism | Redis sorted sets for active and queue, admission rate applied by an atomic Lua script on each status poll (no timer worker) | Phase 6 |

# 13. Interview Preparation Map

| **Question** | **Where the answer lives** |
|--------------|----------------------------|
| Two users tap the same seat at the same millisecond. What happens? | HOLD-1, HOLD-5, concurrency test |
| Redis goes down during a surge. What happens to bookings? | TRF-7, TRAFFIC.md |
| Why does the app call your backend instead of TMDB? | API-1, API-3, API-7 |
| TMDB is down. What does the user see? | API-5, stale fallback test, designed error state |
| User pays, webhook arrives 20 minutes later after the hold expired. | Section 4.6, late webhook tests |
| Show me your design tokens and change one color. | UI-2, `app/src/theme/tokens.ts`, Figma variables |
| Polling, WebSockets, or SSE? What does each cost? | SHOW-5, decision D-5 record |
| What did your load test reveal that you did not expect? | `load-tests/REPORT.md` |

*End of document.*

