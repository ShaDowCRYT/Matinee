# 0012: TMDB region and language defaults

Status: Accepted
Date: 2026-12-10
Source: Phase 2, TMDB backend for frontend (PRD F2 / F3 seed context)

## Problem

`now playing` and `upcoming` depend on region, and the product targets Lagos cinemas (PRD D-3). We need a documented default.

## Decision

- Default `TMDB_REGION=NG` and `TMDB_LANGUAGE=en-US` (configurable via env). `now_playing`/`upcoming` requests pass `region` and `language`.

## Evidence / note

- Real proof (`server/scripts/tmdb-check.ts`, 2026-12-10) against TMDB with region `NG` returned 13 "now playing" results (>= 10) and sample titles including "The Hunger Games: Sunrise on the Reaping". Region NG is kept.

## Why

- NG matches the seeded Lagos cinema context while returning enough results for the catalogue. Language stays en-US for consistent copy.
