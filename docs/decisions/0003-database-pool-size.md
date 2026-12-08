<!-- Copied from rota: docs/decisions/0003-database-pool-size.md (9eb0544). Changes: Phase 0 pool is fixed at 10 (no DB_POOL_MAX variable yet); configurable sizing deferred to load testing. -->

# 0003: Database pool size

Status: Accepted
Date: 2026-12-08
Source: Phase 0, database connection setup (adapted from Rota decision 0003)

## Problem

The server needs a PostgreSQL connection pool. Every open connection uses memory and a connection slot on the database. A pool that is too large can exhaust the database's connection limit when several server instances run. A pool that is too small makes requests wait for a free connection. We need a starting size and a reason for it.

## Options

1. **Pool max 5 per instance.** Safest on small databases, but may queue requests too early.
2. **Pool max 10 per instance, fixed in Phase 0.** Chosen.
3. **Pool max 20 per instance.** More parallel queries, but multiplies quickly across instances.
4. **No pool (one connection per request).** Rejected: slow and wasteful.

## Decision

Use a pool maximum of **10 connections per server instance**, hard-coded as `POOL_MAX = 10` in `server/src/db/pool.ts`. Phase 0 has no `DB_POOL_MAX` environment variable; making the size configurable is deferred until load testing.

## Why

- **(a)** The Neon pooled connection string already shares connections through PgBouncer. That layer multiplexes many clients onto fewer real database connections, so our own pool can stay small.
- **(b)** The free database has small compute. Opening many connections would not make it faster; it would only add memory pressure and contention.
- **(c)** Every server instance creates its own pool. The number of instances multiplied by the pool size must stay well under the database's connection limit. Keeping the pool at 10 leaves room to add instances without exhausting the database.
- **(d)** 10 is a starting point, not a proven number. The Phase 6 load test will confirm it or change it based on measured latency and connection errors.

**Note:** With pooled (PgBouncer) connections, do not rely on session features such as `SET` commands or named prepared statements. Those belong to one session, and the pooler may hand the next query a different backend connection.

## When to revisit

- Phase 6 load testing shows requests waiting for a connection, or connection limit errors.
- We add a `DB_POOL_MAX` environment variable (range 1 to 20, default 10).
- The number of running server instances changes significantly.
- The database plan or its connection limit changes.
- We move from a pooled connection string to direct connections (without PgBouncer).
