import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { users } from "../src/db/schema.js";
import { logDatabaseError } from "./safeDatabaseError.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

function readEmailArg(argv: string[]): string | undefined {
  const index = argv.indexOf("--email");
  if (index === -1) return undefined;
  const value = argv[index + 1];
  return typeof value === "string" && value.trim().length > 0 ? value.trim().toLowerCase() : undefined;
}

async function main(): Promise<void> {
  const email = readEmailArg(process.argv.slice(2));
  if (!email) {
    process.stderr.write("Usage: npm run admin:promote -- --email someone@example.com\n");
    process.exitCode = 1;
    return;
  }

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    process.stderr.write("DATABASE_URL is required\n");
    process.exitCode = 1;
    return;
  }

  const pool = new Pool({ connectionString });
  try {
    const db = drizzle(pool);
    const existing = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    const user = existing[0];
    if (!user) {
      process.stdout.write("user not found\n");
      return;
    }
    if (user.role === "admin") {
      process.stdout.write("already admin\n");
      return;
    }
    const updated = await db
      .update(users)
      .set({ role: "admin", updatedAt: new Date() })
      .where(and(eq(users.id, user.id), eq(users.role, "customer")))
      .returning({ id: users.id });
    process.stdout.write(updated.length > 0 ? "promoted\n" : "already admin\n");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  logDatabaseError("database_error", error);
  process.exitCode = 1;
});
