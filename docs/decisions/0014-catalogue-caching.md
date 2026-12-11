# 0014: Catalogue caching and scope of seat-map endpoints (Phase 3)

Status: Accepted
Date: 2026-12-11
Source: Phase 3 catalogue (PRD F3 SHOW-3, API-8; decisions D-5)

## Problem

Film and showtime reads are read-heavy, and the PRD asks for a 5 minute cache on showtime lists. The SeatMap phase (F4) must also be kept free of a pre-built availability cache. Phase 3 needs to cache the layout only, and it needs to say so in writing.

## Decision

### Keys and TTLs

- Screen layout: `catalogue:v1:layout:<screenId>`, TTL 24h. A screen layout changes only through an admin action, so a day is safe; Phase 5 will invalidate the key when a layout is edited.
- Showtime lists by film: `catalogue:v1:showtimes:movie:<tmdbId>:<from>:<days>`, TTL 300s (5 minutes).
- Showtime lists by cinema: `catalogue:v1:showtimes:cinema:<cinemaId>:<YYYY-MM-DD>`, TTL 300s (5 minutes).
- Key builders live in `server/src/modules/catalogue/cacheKeys.ts`. No string keys are written anywhere else.

### Fail open

- All cache reads and writes go through `server/src/lib/cache.ts` (the Redis wrapper carried over from the TMDB phase). Cache misses or errors fall back to the database and never fail the request.
- Reads validate the cached value with Zod before use; a malformed cached value is treated as a miss.
- Holds, orders, payments, ledger rows, webhook events, idempotency records, and waiting-room admissions are never cached. This phase adds no such cache.

### Scope of the seat map

- Phase 3 exposes `GET /showtimes/:id/seat-map`: the showtime summary, the film and cinema, and the physical layout (rows, columns, and every seat with id, label, grid position, and type, but no availability).
- SHOW-4 (live seat availability) and SHOW-5 (availability polling) move to Phase 4 and are not implemented here. The PRD phase list is updated to say so, and D-5 ("first used in Phase 4") stays accurate.
- No `seatmap:sold:*` cache exists in Phase 3 and none may be introduced ahead of Phase 4.

## Query plan note

`scripts/catalogue-check.ts` prints two plans: with only 168 seeded rows Postgres prefers a sequential scan, so the index proof is taken with `enable_seqscan` off for that session only, and the `(movie_id, starts_at)` index is what keeps the film-over-7-days query fast at production volume.

## Consequences

- Showtime lists survive a burst of first-visit traffic without hitting Postgres for each request, while a changed showtime appears within 5 minutes at worst.
- A Redis outage degrades performance, not correctness. This matches the fail-open rule for cache reads.
- The seat-map endpoint is safe to call from the app before availability work begins, because it never leaks which seats are taken.
