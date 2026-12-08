// Copied from rota: server/scripts/migrate.ts (9eb0544). Changes: one database only; loads server/.env; no shard or team_shards step.
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { logDatabaseError } from "./safeDatabaseError.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({
  path: path.resolve(currentDir, "../.env"),
  quiet: true,
});

const migrationsUrl =
  process.env.DATABASE_URL_DIRECT?.trim() || process.env.DATABASE_URL?.trim();

if (!migrationsUrl) {
  process.stderr.write(
    "DATABASE_URL (or DATABASE_URL_DIRECT) is required to run migrations.\n",
  );
  process.exit(1);
}

async function main(connectionString: string): Promise<void> {
  const pool = new Pool({ connectionString });

  try {
    await migrate(drizzle(pool), {
      migrationsFolder: path.resolve(currentDir, "../drizzle"),
      migrationsTable: "drizzle_migrations",
    });

    process.stdout.write("Migrations completed.\n");
  } finally {
    await pool.end();
  }
}

main(migrationsUrl).catch((error: unknown) => {
  logDatabaseError("database_error", error);
  process.exitCode = 1;
});
