import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { closePool, getPool } from "../src/db/pool.js";
import {
  formatLagosDate,
  formatLagosTime,
  lagosDateRangeUtc,
  todayLagosDate,
} from "../src/modules/catalogue/dates.js";
import { logDatabaseError } from "./safeDatabaseError.js";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLOT_TIMES = ["11:00", "14:00", "17:30", "20:45"] as const;

interface Counts {
  cinemas: number;
  screens: number;
  seats: number;
  movies: number;
  showtimes: number;
}

function write(line = ""): void {
  process.stdout.write(`${line}\n`);
}

async function fetchCounts(): Promise<Counts> {
  const result = await getPool().query<Counts>(`
    SELECT
      (SELECT count(*) FROM cinemas)::int AS cinemas,
      (SELECT count(*) FROM screens)::int AS screens,
      (SELECT count(*) FROM seats)::int AS seats,
      (SELECT count(*) FROM movies)::int AS movies,
      (SELECT count(*) FROM showtimes)::int AS showtimes
  `);
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error("count query returned no row");
  }
  return row;
}

function printCounts(label: string, counts: Counts): void {
  write(
    `${label}: cinemas=${counts.cinemas} screens=${counts.screens} seats=${counts.seats} movies=${counts.movies} showtimes=${counts.showtimes}`,
  );
}

function runSeed(): void {
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(`${npmCommand} run db:seed`, {
    cwd: serverDir,
    encoding: "utf8",
    shell: true,
    windowsHide: true,
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr ?? "seed run failed\n");
    throw new Error("seed run failed");
  }
}

async function printLargeScreen(): Promise<void> {
  const result = await getPool().query<{
    id: string;
    name: string;
    rows: number;
    cols: number;
    seats: number;
    wheelchairs: number;
  }>(`
    SELECT
      s.id,
      s.name,
      s.rows,
      s.cols,
      (SELECT count(*) FROM seats WHERE screen_id = s.id)::int AS seats,
      (SELECT count(*) FROM seats WHERE screen_id = s.id AND type = 'wheelchair')::int AS wheelchairs
    FROM screens s
    WHERE s.rows = 16 AND s.cols = 24
    LIMIT 1
  `);
  const screen = result.rows[0];
  if (screen === undefined) {
    throw new Error("large screen not found (expected 16 rows x 24 grid columns)");
  }
  write(`large screen: ${screen.name} (${screen.rows} rows x ${screen.cols} cols)`);
  write(`large screen seats: ${screen.seats} (expected 352)`);
  write(`large screen wheelchair seats: ${screen.wheelchairs} (expected 6)`);
  if (screen.seats !== 352 || screen.wheelchairs !== 6) {
    throw new Error("large screen seat counts do not match the design");
  }
}

async function printSeedIdempotency(): Promise<void> {
  const before = await fetchCounts();
  printCounts("before re-seed", before);

  runSeed();
  const afterFirst = await fetchCounts();
  printCounts("after seed run 1", afterFirst);

  runSeed();
  const afterSecond = await fetchCounts();
  printCounts("after seed run 2", afterSecond);

  const unchanged =
    afterFirst.cinemas === afterSecond.cinemas &&
    afterFirst.screens === afterSecond.screens &&
    afterFirst.seats === afterSecond.seats &&
    afterFirst.movies === afterSecond.movies &&
    afterFirst.showtimes === afterSecond.showtimes;
  write(`seed idempotent: ${unchanged ? "yes" : "no"}`);
  if (!unchanged) {
    throw new Error("re-seeding changed the row counts");
  }
}

async function printPriceSlots(): Promise<void> {
  const result = await getPool().query<{
    id: string;
    starts_at: Date;
    price_cents: number;
  }>(`
    SELECT id, starts_at, price_cents
    FROM showtimes
    WHERE starts_at > now()
    ORDER BY starts_at
  `);

  const picked = new Map<string, { starts_at: Date; price_cents: number }>();
  for (const row of result.rows) {
    const localTime = formatLagosTime(row.starts_at);
    if ((SLOT_TIMES as readonly string[]).includes(localTime) && !picked.has(localTime)) {
      picked.set(localTime, { starts_at: row.starts_at, price_cents: row.price_cents });
    }
  }

  for (const time of SLOT_TIMES) {
    const row = picked.get(time);
    if (row === undefined) {
      write(`price slot ${time} Lagos: missing`);
      continue;
    }
    write(
      `price slot ${time} Lagos (${formatLagosDate(row.starts_at)}): priceCents=${row.price_cents} startsAt=${row.starts_at.toISOString()}`,
    );
  }
}

async function printExplain(): Promise<void> {
  const pool = getPool();
  const movieResult = await pool.query<{ id: string }>(
    "SELECT id FROM movies ORDER BY tmdb_id LIMIT 1",
  );
  const movieId = movieResult.rows[0]?.id;
  if (movieId === undefined) {
    throw new Error("no movies to explain");
  }

  const from = todayLagosDate();
  const range = lagosDateRangeUtc(from, 7);
  const query =
    "SELECT st.id FROM showtimes st WHERE st.movie_id = $1 AND st.starts_at >= $2 AND st.starts_at < $3 ORDER BY st.starts_at";
  const params = [movieId, range.start, range.end];

  const client = await pool.connect();
  try {
    const normal = await client.query<{ "QUERY PLAN": string }>(
      `EXPLAIN (ANALYZE, BUFFERS) ${query}`,
      params,
    );
    write("EXPLAIN ANALYZE (planner default, tiny seed data):");
    for (const row of normal.rows) {
      write(row["QUERY PLAN"]);
    }

    write("");
    write(
      "EXPLAIN ANALYZE (seq scan excluded for this session only, to show the index at small seed scale):",
    );
    await client.query("BEGIN");
    await client.query("SET LOCAL enable_seqscan = off");
    const indexed = await client.query<{ "QUERY PLAN": string }>(
      `EXPLAIN (ANALYZE, BUFFERS) ${query}`,
      params,
    );
    await client.query("COMMIT");

    let usedIndex = false;
    for (const row of indexed.rows) {
      const line = row["QUERY PLAN"];
      if (line.includes("showtimes_movie_id_starts_at_idx")) {
        usedIndex = true;
      }
      write(line);
    }
    write(
      `index used: ${usedIndex ? "yes" : "no"} (showtimes_movie_id_starts_at_idx)`,
    );
    if (!usedIndex) {
      throw new Error("the (movie_id, starts_at) index was not used");
    }
  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  write("== a) table counts ==");
  printCounts("counts", await fetchCounts());

  write("");
  write("== b) large screen ==");
  await printLargeScreen();

  write("");
  write("== c) seed run twice ==");
  await printSeedIdempotency();

  write("");
  write("== d) one showtime per price slot ==");
  await printPriceSlots();

  write("");
  write("== e) EXPLAIN ANALYZE for a film over 7 days ==");
  await printExplain();
}

try {
  await main();
} catch (error) {
  logDatabaseError("catalogue_check_error", error);
  process.exitCode = 1;
} finally {
  await closePool();
}
