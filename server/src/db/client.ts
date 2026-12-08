// Copied from rota: server/src/db/client.ts (9eb0544). Changes: none.
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";

export function createDb(pool: Pool) {
  return drizzle(pool);
}

export type Database = ReturnType<typeof createDb>;
