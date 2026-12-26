# 0033: Browse data, caching, and deviations

Date: 2026-12-26
Status: Accepted

## Context
Phase 8b adds the public browse screens (3a Home, 3b Search, 4a Film detail, 4b Showtimes) against the existing server `/movies/*` and `/movies/:tmdbId/showtimes` endpoints without changing `/server`.

## Decisions
1. **Hand-written mirrored types:** Response shapes from `server/src/providers/tmdb/types.ts` and `server/src/modules/catalogue/service.ts` are mirrored directly in `app/src/api/types.ts` without adding a runtime validation dependency.
2. **TanStack Query stale times:**
   - Now playing, upcoming, and search: 5 minutes (`NOW_PLAYING_STALE_MS`, `UPCOMING_STALE_MS`).
   - Movie detail: 10 minutes (`MOVIE_STALE_MS`).
   - Movie showtimes: 60 seconds (`SHOWTIMES_STALE_MS`).
3. **Public auth mode:** All browse requests use `auth: "none"`.
4. **Stale indicator:** When any home movie response returns `stale: true`, Home displays the `Saved info` badge on the hero and shows one info `Toast` per session (`"Showing saved listings. Times may have changed."`) with a `Refresh` action.
5. **Stack route params:** Selected `date` and `showtimeId` are passed between 4a Film detail and 4b Showtimes via expo-router search params.
6. **Recorded deviations from design frame `3-browse.png`:**
   - "See all" links on Home rails are omitted because no destination screen exists.
   - Search idle state omits a genre-chip suggestion list because the server has no genre endpoint.
   - `Chip` `soldOut` state is unused because the showtime list endpoint does not report sold-out status.
   - Home hero metadata uses genres (or rating) because `/movies/now-playing` returns `MovieSummary` without `runtimeMinutes` or `certification`.
   - When `upcoming` returns an empty list, Home hides the entire "Coming soon" section (keeping skeleton while loading and error/offline states). See decision 0012 Phase 8 update for the `/discover/movie` upcoming query and 60 s empty-list cache TTL.
