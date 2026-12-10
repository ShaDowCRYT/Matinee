# 0009: Auth and roles (Phase 1)

Status: Accepted
Date: 2026-12-09
Source: Phase 1 platform (PRD AUTH-1..AUTH-5, AGENTS rules 18/20/22/23)

## Decisions
- Auth methods: email + password only (Google deferred by 0007). No password reset in Matinee PRD.
- Passwords: argon2id hash via `@node-rs/argon2`; only hash stored.
- Tokens: access token JWT (jose HS256) TTL 15 minutes; refresh token opaque, TTL 30 days, rotated on every use. Refresh reuse returns 401 and revokes the whole family.
- Access token carries only user id (`sub`). It never carries role.
- `requireAdmin` loads role from primary DB on every admin request; role change takes effect on next request.
- Signup/login rate limits: Redis fixed-window, per IP and per email; fail closed (503 `RATE_LIMIT_UNAVAILABLE` when Redis unavailable). Uses Rota limits (signup 5/hour/IP, login 10/15min/IP + 5/15min/email).
- Lua scripts go through the `lib/redis.ts` adapter, so only that file knows ioredis's eval argument order.
- Read-your-own-writes: Redis marker `ryow:<userId>` TTL 5s after successful non-GET; falls back to primary on Redis check failure.
- Logout-all revokes all refresh tokens for the user.

## Consequence
- Admin promotion is a server-side script (`npm run admin:promote -- --email ...`), not a client action.
- Real DB/Redis proofs required for auth/concurrency-sensitive behavior.
