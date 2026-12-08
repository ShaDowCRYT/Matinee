// Copied from rota: server/src/db/pool.ts (9eb0544). Changes: single database; read routing deferred to Phase 1; pool size fixed at 10 per decision 0003.
import { Pool } from "pg";

import { env } from "../config/env.js";
import { getErrorMessage } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { createDb, type Database } from "./client.js";

// Rota decision 0003: 10 connections per server instance, a starting point the
// Phase 9 load test can revisit. The DB_POOL_MAX override arrives with read
// routing in Phase 1.
const POOL_MAX = 10;

let primaryPool: Pool | undefined;
let database: Database | undefined;

function createPool(connectionString: string): Pool {
  const created = new Pool({
    connectionString,
    max: POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  created.on("error", (error) => {
    logger.error("idle database client error", {
      error: getErrorMessage(error),
    });
  });

  return created;
}

export function getPool(): Pool {
  if (primaryPool !== undefined) {
    return primaryPool;
  }

  primaryPool = createPool(env.DATABASE_URL);
  return primaryPool;
}

export function getDatabase(): Database {
  if (database !== undefined) {
    return database;
  }

  database = createDb(getPool());
  return database;
}

export async function checkDatabase(): Promise<void> {
  await getPool().query("SELECT 1");
}

export async function closePool(): Promise<void> {
  const current = primaryPool;
  primaryPool = undefined;
  database = undefined;

  if (current !== undefined) {
    await current.end();
  }
}
