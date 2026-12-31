# Matinee Learning Log

Write your own 3 to 4 line entry after each task, in your own words, without AI.
Use a `## <date>: <phase>, <task>` heading for each entry.

## 2026-12-08: Phase 0, foundations

Phase 0 built the basic Matinee system, including a Node.js server, PostgreSQL, Redis, and an Expo mobile app that displays the server's health status.

The server checks whether PostgreSQL and Redis are working and reports their status through the /health endpoint. The mobile app displays whether both services are ready or shows an error.

Redis health checks were added, and the server was tested to confirm it returns a 503 error when Redis is unavailable. Some missing documentation and code issues were also fixed.

All automated checks passed, including builds, type checks, linting, 34 tests, secret scanning, and environment isolation.

## Phase 1 - Platform (2026-12-09)
- Phase 1 successfully established Matinee's authentication and security foundation, including email/password authentication, Argon2id password hashing, refresh-token rotation, and database-backed user roles.
- Implemented Redis rate limiting, admin authorization, database read/write routing, and read-your-own-writes support.
- All 12 verification checks passed, with 46 server tests passing and security checks completed.
- Google sign-in remains deferred due to native setup requirements; all other Phase 1 requirements are met.

## Phase 2 - TMDB backend for frontend (2026-12-10)
- Phase 2 successfully integrated TMDB into Matinee, providing server-side movie endpoints for now-playing, upcoming, search, and movie details.
- Implemented secure API communication, Redis caching, stale-data fallback, automatic retries, timeout handling, and request validation.
- Real TMDB and Redis tests passed, including cache performance and failure recovery. All 12 verification checks passed.
- TMDB attribution (API-6) is deferred to Phase 8.

## 2026-12-11: Phase 3, catalogue

Phase 3 introduced Lagos cinemas, realistic screen layouts, and seven days of movie showtimes, seeded using TMDB now-playing films.

Built three cinemas with six screens, including a large 352-seat screen with wheelchair spaces, and public endpoints for browsing cinemas, showtimes, and seat layouts.

Implemented Redis caching with PostgreSQL fallback when caching fails. Live seat availability is deferred to Phase 4.

In short: Matinee now has cinemas, seats, and showtimes that users can browse.

## 2026-12-14: Phase 4, holds

Phase 4 implemented atomic seat reservations, owner-checked hold releases, an 8-seat limit, and database-level duplicate booking protection.

Built a near-real-time seat availability endpoint with a 3-second polling interval, Redis-based holds, and sold-seat priority over held seats.

Added comprehensive logging, race-condition protection, documentation, and proof files. All 12 verification checks passed, with 115 server tests and 8 app tests passing.

In short: Matinee can now temporarily reserve seats, prevent two users from holding the same seat, and display updated seat availability. Phase 4 is complete but not yet committed.

## 2026-12-19: Phase 5b, expiry refunds and tickets

Phase 5b implemented automatic order expiry, hold release, late-payment handling, and automated refunds through Flutterwave. Late payments only proceed when seats are still available; otherwise, refunds are queued.

Added signed QR tickets with verification, admin showtime cancellation, automatic refunds for affected paid orders, and paginated /me/tickets.

Real checkout-to-refund proof passed, and all 12 verification checks passed. Phase 5b is complete but has not been pushed.

## 2026-12-21: Phase 6, traffic control

Phase 6 strengthened Matinee's traffic management by implementing waiting-room admission controls, route-level rate limits, and protection against excessive seat-hold requests.

Implemented one-user-per-second admission, Redis failure handling, and safeguards preventing queued users from holding seats.

Added real API proof, expanded automated tests, and verified that all 12 checks passed, including 281 server tests and 8 app tests.

## 2026-12-24: Phase 7, design system in code

Phase 7 translated the Figma design system into code, creating a central design-token file and 16 reusable UI components.

Added custom fonts, dark/light mode, a component gallery, and automated tests for design consistency and accessibility contrast.

Updated dependencies, replaced Expo Go with an EAS development build, and strengthened verification to prevent hardcoded layout values.

In short: Matinee now has a consistent, reusable design system that closely follows its Figma designs.

## 2026-12-25: Phase 8a, app foundation, onboarding and auth

Phase 8a built Matinee's mobile foundation, including a centralized API client, secure session management, automatic token refresh, and first-launch routing.

Implemented onboarding, welcome, sign-in and sign-up screens, alongside six reusable UI components, haptics, accessibility improvements, and Sentry error monitoring.

In short: Matinee now has a working app foundation with onboarding and authentication ready for the next phase.

## 2026-12-26: Phase 8a, sign-up password policy

Sign-up now checks passwords on the server for length, common and predictable patterns, email fragments, and known data breaches using Have I Been Pwned k-anonymity, with the breach lookup failing open if the service is unreachable.

Weak sign-ups return stable reasons that the app maps to specific messages under the password field, while login still accepts older weaker passwords and runs a dummy hash check for unknown emails so timing does not reveal registered accounts.

Added AUTH-7, decision 0037, updated the proof scripts to use strong passwords, and all verification checks passed.

## 2026-12-27Phase 8c Waiting room, seats
Phase 8c implemented Matinee's complete seat-booking experience, including the sign-in gate, waiting room, and interactive seat-selection screen.

Added live availability polling, optimistic seat holds/releases, server-synchronised hold countdowns, and handling for expired, cancelled, offline, and busy states.

Implemented protection against stale API responses and rapid repeated taps, with supporting tests and architectural documentation.

## 2026-12-30: Phase 8d, pay and tickets

Phase 8d built the app-side checkout, payment confirmation, and ticket experience. Checkout creates the order with idempotency protection, opens Flutterwave's hosted checkout, and handles leaving, expiry, and failure states. Confirming polls the server until the verified status arrives; the app never decides payment succeeded. Ticket and My tickets screens render server-issued QR tokens, with upcoming/past filters, pagination, pull-to-refresh, and paid/refund/error states. Added tests for checkout logic, polling, pagination, and ticket rules; app now has 120 passing tests. No server code changed.

## 2026-12-31: Phase 8d, append-only payment logs

Built a comprehensive, append-only payment logging system that records every payment decision, status change, webhook event, and refund activity without storing sensitive information.

Added strict metadata filtering, duplicate-event protection, transaction-aware logging, an admin payment timeline endpoint, and supporting documentation.

Tested normal payments, late payments, refunds, failed orders, and cancelled showtimes using both a fake provider and a real Flutterwave test payment.
