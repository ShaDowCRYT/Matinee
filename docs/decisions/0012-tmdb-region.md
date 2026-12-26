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

## Phase 8 update (2026-12-26)

- TMDB `/movie/upcoming?region=NG&language=en-US&page=1` returned an empty list, which was cached in Redis as `tmdb:v1:fresh:upcoming:NG:en-US:1` (TTL `20669` s) and `tmdb:v1:stale:upcoming:NG:en-US:1` (TTL `603869` s).
- For `upcoming` only, `server/src/providers/tmdb/cache.ts` now queries `/discover/movie` without `region`, using `primary_release_date.gte` = tomorrow in `Africa/Lagos`, `primary_release_date.lte` = 90 days ahead in `Africa/Lagos`, `sort_by=popularity.desc`, `with_release_type=2|3`, `include_adult=false`, and `language` from config.
- Titles already present in `nowPlaying(1)` are excluded so Home rails never duplicate a film.
- Empty `upcoming` results are cached for 60 seconds only and are not written as the 7-day stale copy. Non-empty results keep the 6-hour fresh TTL and 7-day stale copy.
- `now_playing` keeps `region=NG`.
