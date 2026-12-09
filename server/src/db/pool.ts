// Copied from rota: server/src/db/pool.ts (9eb0544). Changes: single database, no shards; optional DATABASE_READ_URL read pool (falls back to primary); fixed pool size per decision 0008.
import { Pool } from "pg";

import { env } from "../config/env.js";
import { getErrorMessage } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { createDb, type Database } from "./client.js";

// Decision 0008: 10 connections per pool per server instance (starting point).
const POOL_MAX = 10;

let primaryPool: Pool | undefined;
let readPool: Pool | undefined;
let primaryDatabase: Database | undefined;
let readDatabase: Database | undefined;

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
  if (primaryPool !== undefined) return primaryPool;
  primaryPool = createPool(env.DATABASE_URL);
  return primaryPool;
}

export function getReadPool(): Pool {
  if (env.DATABASE_READ_URL === undefined) return getPool();
  if (readPool !== undefined) return readPool;
  readPool = createPool(env.DATABASE_READ_URL);
  return readPool;
}

export function getDatabase(): Database {
  if (primaryDatabase !== undefined) return primaryDatabase;
  primaryDatabase = createDb(getPool());
  return primaryDatabase;
}

export function getReadDatabase(): Database {
  if (env.DATABASE_READ_URL === undefined) return getDatabase();
  if (readDatabase !== undefined) return readDatabase;
  readDatabase = createDb(getReadPool());
  return readDatabase;
}

export async function checkDatabase(): Promise<void> {
  const pools = [getPool(), ...(env.DATABASE_READ_URL === undefined ? [] : [getReadPool()])];
  await Promise.all(pools.map((current) => current.query("SELECT 1")));
}

export async function closePool(): Promise<void> {
  const pools = [
    ...(primaryPool === undefined ? [] : [primaryPool]),
    ...(readPool === undefined ? [] : [readPool]),
  ];
  primaryPool = undefined;
  readPool = undefined;
  primaryDatabase = undefined;
  readDatabase = undefined;
  await Promise.all(pools.map((current) => current.end()));
}
