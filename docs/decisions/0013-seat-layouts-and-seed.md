# 0013: Seat layouts and catalogue seed (Phase 3)

Status: Accepted
Date: 2026-12-11
Source: Phase 3 catalogue (PRD F3 SHOW-1, SHOW-2; decisions D-2, D-3)

## Problem

Matinee needs invented Lagos cinemas with realistic screens and 7 days of showtimes for the films that TMDB reports as now playing. At least one screen must have 300+ seats for the later SeatMap work. The seed must be safe to run repeatedly and must never duplicate rows.

## Decision

### Layouts

- Large screen: 16 rows (A to P), 22 seats per row split by two aisles into blocks of 4 | 14 | 4. Grid width is 24 columns (22 seats + 2 empty aisle columns). Total: 352 seats. Row A has 6 wheelchair spaces (A3, A4, A5, A17, A18, A19), three beside each aisle, nearest the entrance.
- Small screen: 10 rows (A to J), 14 seats per row split by one centre aisle (7 | 7). Grid width is 15 columns (14 seats + 1 empty aisle column). Total: 140 seats. Row A has 2 wheelchair spaces (A7, A8) beside the centre aisle.
- `seat.grid_row` and `seat.grid_col` are 0-based. Aisle columns contain no seat rows. `screen.rows` and `screen.cols` store the grid size, so the large screen is 16 x 24 and a small screen is 10 x 15.
- The generator is a pure function in `server/src/modules/catalogue/layout.ts`; the same spec drives the seed and the layout tests.

### Invented cinemas (D-3)

- Marigold Screenhouse, Lekki, 14 Palmview Avenue: one large screen plus one small screen.
- Cobalt Cinema Hall, Ikeja, 6 Harmony Close: two small screens.
- Palmline Picture House, Victoria Island, 27 Lagoon Drive: two small screens.

The names, addresses, and branding are invented. No real chain or cinema name is used, and no name resembles Filmhouse, Genesis, Silverbird, EbonyLife, Kada, Viva, Blue Pictures, Ozone, Nu Metro, FilmOne, IMAX, or any IMAX-branded name. Real Lagos area names are used only in the `area` field.

### Films

- The seed calls `TmdbService.nowPlaying(1)` and takes the first 8 results. It never calls TMDB directly.
- For each film it calls `TmdbService.movie(id)` and upserts `movies` with the title, full poster and backdrop URLs built by the TMDB mapper, runtime, rating, and `synced_at`.

### Showtimes

- 7 Lagos dates starting today. Four slots per screen per day: 11:00 (600 cents), 14:00 (600), 17:30 (900), 20:45 (1200). Currency USD (D-2).
- Lagos time is Africa/Lagos (UTC+1, no daylight saving). Slot wall-clock times are converted to UTC `timestamptz` through `lagosLocalToUtc`, so 23:30 Lagos is stored as 22:30 UTC the same day.
- The large screen always shows the most popular now-playing film (the first TMDB result) for all four slots. Films rotate across the five small screens so every one of the 8 films appears somewhere every day.

### Idempotent seed

- Cinemas are upserted on `name`; screens on `(cinema_id, name)`; seats on `(screen_id, row_label, seat_number)`; movies on `tmdb_id`.
- Showtimes are inserted with `ON CONFLICT DO NOTHING` on `(screen_id, starts_at)`. A re-run on the same day changes no counts. A re-run on a later day adds only new days and keeps existing rows (including any future cancelled status), so the seed never duplicates or resets data.
- `npm run db:seed` prints row counts only and reports database errors through `safeDatabaseError`.

## Consequences

- One screen has 352 seats, satisfying the 300+ seat requirement.
- Layout tests cover seat counts, unique labels, unique grid positions, empty aisle columns, and wheelchair counts and positions.
- The seed depends on a valid TMDB token; the token stays server-side.
