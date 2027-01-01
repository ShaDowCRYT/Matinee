# AGENTS.md: Matinee

This file tells you HOW to behave while building Matinee. The PRD tells you WHAT to build.
Every rule here is an order.

## 1. What this project is

Matinee is a cinema ticket booking app. Users browse films (data from TMDB, through our server), pick a showtime, enter a waiting room when traffic is high, hold seats on a seat map, pay with Flutterwave in test mode, and get a QR ticket. The system must never sell one seat twice and must stay up under a surge. The interface must look and feel like a top-company product.

- Building: Mobile Task B, PRD Draft v1.0. The PRD is the source of truth. It lives at `docs/Matinee-PRD.md`.
- If the PRD and this file disagree about what to build, stop and ask.
- Current phase: **Phase 8e account and polish. Phases 0 to 8d are done.**
- Platform: Android EAS development build (dev client). The developer works on Windows in PowerShell.
- The developer is a beginner. Before each step, explain it in simple English. Explain any new term in one line. Do one task at a time and wait for "ok" before the next.

## 2. What is locked

Never change, swap, upgrade, or "improve" these.

**App**
- React Native with Expo SDK 58, expo-router. Android EAS development build (dev client, not Expo Go).
- TanStack Query (server state), Zustand (client state), expo-secure-store (tokens), @shopify/flash-list (lists).
- react-native-reanimated and react-native-gesture-handler (animation, gestures, SeatMap zoom and pan, BottomSheet).
- expo-haptics, expo-image (progressive, cached images), expo-web-browser (hosted checkout), expo-font, react-native-svg with react-native-qrcode-svg (QR ticket), @sentry/react-native.
- @expo-google-fonts/dm-sans, @expo-google-fonts/dm-serif-display, expo-linear-gradient, expo-dev-client. react-native-worklets only if the installed reanimated version requires it.
- Design tokens live only in `app/src/theme/tokens.ts`. Figma is the source of truth for every visual decision.

**Server**
- Node.js LTS, Express 5, TypeScript (strict mode), Zod, Drizzle ORM with the `pg` driver, jose, @node-rs/argon2, ioredis, BullMQ, Vitest, ESLint.
- PostgreSQL in one database (no sharding simulation in Matinee; SHARDING.md is a plan only).
- Redis for holds, cache, rate limits, waiting room, and queues.
- Payments: Flutterwave, test mode only, USD, behind one adapter in `server/src/providers/payments`.
- Film data: TMDB, behind one provider in `server/src/providers/tmdb`.
- Load tests: k6. Error tracking: Sentry on app and server.

**Local ports and names** (Rota may run on the same machine)
- Docker Compose project name: `matinee`. Container names start with `matinee-`.
- Postgres: host port **5440**. Redis: host port **6390**. API: port **3100**. Expo: port **8082**.
- Never use ports 5432, 5433, 6379, 3000, 3001, or 8081.
- Bind Docker ports to `127.0.0.1` only.

**Deployed**
- Database: a separate Neon database for Matinee (Frankfurt). Pooled string with `sslmode=verify-full&channel_binding=require`.
- Redis: Upstash (TLS, `rediss://`). Hosting: Render free plan, Frankfurt, `TRUST_PROXY_HOPS=2`.
- Load tests never run against Upstash or Neon. They run against local Docker.

**Banned**
- Redux, Prisma, Hono, NestJS, Next.js API routes, other queue libraries, other test runners, Skia, any UI kit (NativeBase, Tamagui, React Native Paper, gluestack, and similar).
- Any bottom-sheet library (decision D-9) and Socket.IO, WebSockets, or SSE for seat updates (decision D-5), unless the developer changes those decisions.
- AsyncStorage anywhere (Matinee has no offline requirement).
- Do not add any package that is not listed here. Ask first and say what it does.

**Copied from Rota**
- Reuse Rota's modules and tests wherever the PRD says "copied from Rota". Source: `github.com/ShaDowCRYT/rota` at commit `9eb0544`. Local path: `C:\Users\HomePC\Documents\Dev and Design\rota`. Read from it; never write to it.
- Every copied file starts with this comment: `// Copied from rota: <path in rota> (9eb0544). Changes: <one line, or "none">.`
- Copy the matching tests with the module. Remove Rota-only concepts (teams, shards, push, settings, plans) instead of leaving dead code.
- Never copy Rota's `.env`, secrets, or Render service IDs.

**Confirmed decisions** (PRD section 12.3)
- D-1 to D-10 were confirmed by the developer on 7 December 2026. They are locked. Their record is `docs/decisions/0001-matinee-open-decisions.md`.

## 3. What must never happen

Breaking ANY rule below means the task FAILED, even if the code runs and the tests pass. IDs point to the PRD.

**Seats and concurrency**
1. A seat hold is one atomic Redis command: `SET hold:{showtimeId}:{seatId} {userId} NX EX 600`. Never check-then-set in two steps. Never hold seats in a JavaScript object or Map. (HOLD-1)
2. Release and TTL refresh are owner-checked in one Lua script. Never `DEL` a hold key without checking the owner. (HOLD-2, PAY-4)
3. `bookings` has a unique constraint on `(showtime_id, seat_id)`. Never remove it, weaken it, make it partial, or catch its error and continue as if the booking succeeded. (HOLD-5)
4. Holds require an active waiting-room admission and respect the 8-seat limit. Enforced on the server. (HOLD-3, HOLD-6)
5. Never cache hold keys, orders, payment status, ledger rows, webhook events, idempotency records, or waiting-room admissions.

**Money and payments**
6. Every amount is a whole number in the smallest unit (cents). Never use decimals or floats for money. Anywhere, ever. (PAY-1)
7. The server calculates subtotal, service fee, and total. Multiply first, divide last, round down. The app only displays amounts from the server. (PAY-2)
8. Only a verified Flutterwave webhook, processed in a background job, can mark an order paid. The redirect and the app never decide success. (PAY-5)
9. On every webhook: compare `verif-hash` in constant time, reject a bad one, store the event ID (unique), skip a duplicate, queue a job, return 200 fast. The worker verifies by transaction ID and checks amount and currency before applying. (PAY-6)
10. Checkout requires an `Idempotency-Key`. A repeated key returns the stored result. (PAY-3)
11. The ledger is append-only, protected by a database trigger. Never UPDATE or DELETE a ledger row. Fix mistakes with new rows. (PAY-11)
12. A late webhook follows PRD section 4.6 exactly. The user never loses money; the database decides who owns a seat. (PAY-8)
12a. Every payment state change writes a `payment_log` row (in the same transaction when one exists). Never put secrets, tokens, payloads or personal data in it.
13. Amount conversion for Flutterwave happens only inside the payment adapter.

**TMDB**
14. The app never calls the TMDB API. Only the server does. The TMDB credential lives only in server environment variables. (API-1)
15. Only `server/src/providers/tmdb/mapper.ts` knows TMDB's response shape. No other file reads a TMDB field name. (API-2)
16. Every cached TMDB item has a TTL. Retry with exponential backoff only on timeouts, 5xx, and 429. Serve the stale copy when TMDB fails. (API-3 to API-5)
17. Keep TMDB attribution in the app. (API-6)

**Access and security**
18. Check authentication and role on the server for every endpoint, using PRD section 2.1. Never trust a role sent by the client.
19. A user can only read their own orders and tickets. Another user's order returns 404.
20. Validate every request body, query, and param with Zod before using it. Reject bad input with 400.
21. No secrets in the repo, the app, the chat, or logs. Secrets live only in server environment variables. Never put a secret in an `EXPO_PUBLIC_` variable. Keep `.env.example` current with names only. Never commit `.env`.
22. Tokens in the app live in expo-secure-store only. Keep Rota's single-flight token refresh (the server treats a reused refresh token as theft).
23. Rate limit with Redis, never an in-memory object. Rate limits and holds fail closed when Redis is down; cache reads fail open. Return 429 with `Retry-After`. (TRF-4, TRF-7)

**Design and UI**
24. Hex and rgba colours are allowed ONLY in `app/src/theme/tokens.ts`. No hard-coded colors, font sizes, spacing, radii, shadows, or durations outside `app/src/theme/tokens.ts`. No `margin: 13`. Spacing uses multiples of 4.
25. Never build a screen before its Figma export exists in docs/design/screens/ (an export of the Figma frame counts as the shared frame). Match the frame. If the frame and the PRD disagree, stop and ask.
26. Every screen has designed loading (skeleton, not spinner), empty, and error states. A blank screen is a bug.
27. Every pressable and image has an accessibility label. Touch targets at least 44 by 44. Text scales with the system font size. Text contrast at least 4.5:1 in both themes.
28. Components live in `app/src/components/` and use only tokens. Screens compose components; they do not restyle them inline.

**Data and behavior**
29. Slow or unreliable work (webhooks, refunds, hold expiry, TMDB warm-ups) runs as a BullMQ job with exponential backoff and a failed list.
30. Log every request with request ID, user ID, route, response time, and result. Log every job attempt and every hold outcome. Never log tokens, keys, or full card or payment payloads.
31. Out of scope: iOS builds, live payments, store publishing, push notifications, an operator dashboard, customer-initiated cancellation, real cinema brands.

## 4. How the work is arranged

```
matinee/
  AGENTS.md
  .env.example            names only, no values (server/.env.example and app/.env.example)
  docker-compose.yml      project "matinee": Postgres 5440, Redis 6390
  docs/                   Matinee-PRD.md, WORKFLOW.md, ARCHITECTURE.md, TRAFFIC.md,
                          SHARDING.md, COMPONENTS.md, DESIGN.md, LEARNING-LOG.md,
                          decisions/, perf/, proofs/
  load-tests/             k6 scripts, setup script, REPORT.md
  scripts/                verify.mjs, proof scripts
  app/src/
    app/                  expo-router routes (thin: render a screen)
    screens/              screen components
    components/           the component library (12+), one folder or file each
    features/<name>/      api hooks, state, logic per feature (auth, movies, showtimes,
                          seats, waitingRoom, checkout, tickets, gallery)
    api/                  client, authed fetch, error mapping
    theme/                tokens.ts, useTheme.ts
  server/src/
    config/               env loading (validated with Zod)
    middleware/           auth, request ID, rate limit, overload guard, error handler
    db/                   pool, read routing, read-your-own-writes, schema, migrations
    modules/<name>/       routes, service, repository, schema, tests
                          (auth, movies, catalogue, holds, waitingRoom, orders, admin)
    jobs/                 queues and workers
    providers/            payments (Flutterwave), tmdb (client, mapper, cache)
    lib/                  logger, redis, cache, errors, tokens, small helpers
```

Layer rules:
- Routes only validate (Zod), check auth and role, and call a service. No SQL, no Redis commands, no business rules in routes.
- Services hold the business rules. Repositories are the only place SQL runs. Hold and waiting-room Redis scripts live in their module's `store.ts`.
- Only `providers/payments` knows Flutterwave's data shape. Only `providers/tmdb/mapper.ts` knows TMDB's shape.
- The webhook route only verifies, stores the event, queues a job, and returns. Workers do the rest.
- Pure functions (service fee, order state transitions, seat-map merge) have no database or network access, so tests cover them fully.
- A module never reads another module's repository. It calls that module's service.
- The app talks only to the Matinee server (plus TMDB's keyless image CDN for image files, PRD API-7).
- Migrations are SQL files, one per change. Never edit a migration that has already run.

## 5. How the code should look

- TypeScript strict mode. No `any`. ES modules. async/await.
- Use Node.js LTS and current stable versions of Expo and libraries. No deprecated APIs.
- Small functions that do one job. Clear names. Comments explain WHY, not what.
- No dead code, no commented-out code, no `console.log` (use the logger). Extract repeated code.
- Consistent error codes: 400, 401, 403, 404, 409, 429, 503. Error bodies carry a stable `code` string.
- Commands you give the developer are for Windows PowerShell. Use `Select-String`, not `grep`. Do not use bash-only syntax.
- Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`). One feature per branch. Commit or push ONLY when the developer asks.

**Lessons from Rota (follow them)**
- Tests use REAL database error shapes. Drizzle wraps Postgres errors; the code, constraint, table, and column are in `error.cause`.
- Proof scripts print errors safely: only code, constraint, table, and column from `error.cause`. Never the connection string or the full error.
- Tests pass with no `.env` file and no environment variables. Importing a module must not require configuration.
- Expo Router tabs do not inherit params. Share IDs through context or the URL, not tab params.
- Slow k6 failures mean queueing. Check rate-limit ordering and query counts first.
- Free Render sleeps and needs `TRUST_PROXY_HOPS=2`.

## 6. What counts as done

A task is done only when ALL of these are true:
1. `npm run build` and the type check finish with zero errors. Lint and all tests pass.
2. Every PRD requirement ID in the task has evidence: test output, the database record, or the Redis key, shown to the developer. UI tasks also need a screenshot or screen recording compared with the Figma frame.
3. `.env` is not staged, and no secret appears in the diff.
4. Docs are updated. A decision record is added to `docs/decisions/` if a choice was made.
5. Tests pass with no `.env` file and no environment variables.

Finish every task with:
- A checklist of each PRD requirement ID, marked Met or Not met, with evidence. Never say "done" while any item is not met. Say which one and why.
- A summary of at most 8 lines in simple English: what was built, how to approach building it from scratch, and a plain re-explanation of the task.
- The "Choices I made" list.
- A reminder for the developer to write their own 3 to 4 line entry in `LEARNING-LOG.md` without AI.

Follow `docs/WORKFLOW.md` for every task. Run: `node scripts/verify.mjs`

## 7. What to do when unsure

Stop and ask. Never guess.
- Never add a feature, endpoint, screen, component, or table that the PRD does not list. Never invent scope.
- Never start a later phase early, even "just a little."
- Never change a locked choice. Never weaken or skip a rule in section 3 to make something work.
- Never write a workaround, hack, or tangled code to get past a problem. Stop and explain the problem instead.
- Never disable a check, test, lint rule, or type rule to make a build pass. The only approved exception is `"skipLibCheck": true` in the server tsconfig (carried over from Rota decision 0004).
- For anything the PRD or this file does not settle, give at most 2 options with one recommendation and wait for the developer's answer. Then record it in `docs/decisions/`.
- If two rules conflict, or the PRD is unclear, stop and say exactly which lines conflict.

## 8. Phase 8 app rules

8.1 Screens are built only from components in `app/src/components`. If a screen needs something new, add it as a component first (tokens only, documented in `COMPONENTS.md`, shown in the gallery).
8.2 The server is the authority. The app shows prices, fees, totals, statuses and seat availability exactly as the server sends them. It never calculates money, never decides that a payment succeeded, and never assumes a seat is free or held.
8.3 Server data goes through TanStack Query; client-only state through Zustand or React state. The refresh token lives in SecureStore only; the access token lives in memory only. No AsyncStorage.
8.4 Every screen has loading (Skeleton, not a spinner), empty and error versions as in the spec. A blank screen is a bug.
8.5 API errors are handled by their code through `api/errors.ts`. 429 and 503 show the Busy state with Retry; network failures show the Offline state. Never show raw server messages, status codes or stack traces.
8.6 Copy: sentence case, no exclamation marks, no "please". Use the spec's wording.
8.7 Polling uses the interval the server returns (availability `pollAfterMs`, waiting room `pollAfterSeconds`). Stop polling when the screen loses focus or the app goes to the background; refetch immediately on return.
8.8 Money is shown by one helper (integer cents to "$9.00", no floating point division).
8.9 Dates and times are shown in Africa/Lagos time.
8.10 Accessibility on every screen: labels, roles, 44 pt targets, text scaling to 1.4, announcements for toasts and alerts, reduce motion respected.
8.11 Never log or send tokens, emails or payment details to the console, Sentry or any analytics.
8.12 Fictional film titles appear only in the gallery and tests; real screens show server data.
