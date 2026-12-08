# 0001: Matinee confirmed decisions (D-1 to D-10)

Status: Accepted
Date: 2026-12-07
Confirmed: 2026-12-07 by the owner
Source: docs/Matinee-PRD.md section 12.3

The owner confirmed D-1 to D-10 on 7 December 2026. They are locked: build with them as written. Do not change, swap, or "improve" them without the owner changing the decision.

| ID | Decision | Confirmed choice | Why (from PRD section 12.3) | Status | Date | First used in |
|----|----------|------------------|-----------------------------|--------|------|---------------|
| D-1 | Repo name and layout | `matinee`, one repo with `/app` and `/server` | One repo keeps the app and server together; Phase 0 was built this way. | Accepted | 2026-12-07 | Phase 0 |
| D-2 | Currency and price range | USD cents (Flutterwave test account works in USD). Seeded prices 600 to 1200 cents. README notes NGN/kobo for production. | Flutterwave's test account works in USD; prices stay in whole cents. | Accepted | 2026-12-07 | Phase 3 |
| D-3 | Cinemas | Invented names set in Lagos, no real chain branding | Invented Lagos cinemas avoid real chain branding. | Accepted | 2026-12-07 | Phase 3 |
| D-4 | Google sign-in | Include only if Rota's module copies across with little work. Otherwise email and password only. | Only worth taking if Rota's Google module copies with little work. | Accepted | 2026-12-07 | Phase 1 |
| D-5 | Live seat updates | Polling every 3 seconds against a cheap cached availability endpoint | Cheap cached polling gives near-real-time updates without a live socket. | Accepted | 2026-12-07 | Phase 3 |
| D-6 | Service fee | `max(50, floor(subtotal × 8 ÷ 100))` cents, settings in config | A 50-cent floor and 8% rate, kept in config. | Accepted | 2026-12-07 | Phase 5 |
| D-7 | Late webhook | Book if seats are still free, otherwise automatic refund (section 4.6) | Book if seats are free, else refund; the user never loses money. | Accepted | 2026-12-07 | Phase 5 |
| D-8 | Load test target | Full test local, smoke run on Render | Local Docker proves the design; Render only needs a smoke run. | Accepted | 2026-12-07 | Phase 9 |
| D-9 | BottomSheet | Build our own on Reanimated and Gesture Handler (no bottom-sheet library) | No bottom-sheet library is allowed, so we build our own. | Accepted | 2026-12-07 | Phase 7 |
| D-10 | Waiting room mechanism | Redis sorted sets for active and queue, admission rate applied by an atomic Lua script on each status poll (no timer worker) | Atomic Lua admission on each poll, so no timer worker is needed. | Accepted | 2026-12-07 | Phase 6 |
