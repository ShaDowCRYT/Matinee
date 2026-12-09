# 0008: Matinee database pool sizes (Phase 1)

Status: Accepted
Date: 2026-12-09
Source: Phase 1 platform (read/write routing + pool)

## Decision
- Primary pool max: 10 connections per server instance.
- Read pool max: 10 connections per server instance (only created when `DATABASE_READ_URL` is set; otherwise reads use primary).
- Fixed in code for now (`server/src/db/pool.ts`). No env override yet.

## Why
- Matinee uses one Postgres database (no sharding). Neon pooled connection strings already sit behind PgBouncer.
- Neon free/small compute and connection limits mean small pools are safer than large ones.
- A single Render instance with two pools (10+10 max worst case) stays within reasonable limits; if read URL is unset locally, only 10 connections exist.
- This is a starting point; Phase 9 load tests will confirm or adjust.

## Revisit when
- Load tests show connection waits/errors.
- Instance count or DB plan changes.
- We move to direct (non-pooled) connections.
