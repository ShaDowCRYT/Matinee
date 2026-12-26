import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { eq } from "drizzle-orm";

import { getDatabase, getPool, closePool } from "../src/db/pool.js";
import { refreshTokens, users } from "../src/db/schema.js";
import { closeRedis } from "../src/lib/redis.js";
import { createPasswordService } from "../src/lib/password.js";
import { hashRefreshToken } from "../src/lib/refreshToken.js";
import { createTokenIssuer } from "../src/lib/tokens.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import { createAuthService } from "../src/modules/auth/service.js";
import { logDatabaseError } from "./safeDatabaseError.js";
import { proofPassword } from "./proofPassword.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

function shortId(id: string): string {
  return id.slice(0, 8);
}

async function main(): Promise<void> {
  const email = `proof+${randomUUID()}@example.com`;
  const password = proofPassword("auth");

  // Ensure pool is created from env-loaded config.
  getPool();
  const db = getDatabase();
  const authService = createAuthService({
    repository: createAuthRepository(db, db),
    passwords: createPasswordService(),
    tokens: createTokenIssuer({
      secret: process.env.JWT_ACCESS_SECRET ?? "dev-only-secret-change-me-please-32-chars",
      ttlSeconds: 900,
    }),
    refreshTtlDays: 30,
  });

  // a) sign up
  const signup = await authService.signup(email, password);
  const [userRow] = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.id, signup.user.id))
    .limit(1);
  console.log(`a) signup: id=${shortId(userRow?.id ?? "")} email=${userRow?.email ?? ""} role=${userRow?.role ?? ""}`);

  // b) login
  const login = await authService.login(email, password);
  console.log(`b) login: access=issued refresh=issued (user=${shortId(login.user.id)})`);

  // c) refresh -> new refresh token; old used_at set
  const oldHash = hashRefreshToken(login.refreshToken);
  await authService.refresh(login.refreshToken);
  const [oldRow] = await db
    .select({ usedAt: refreshTokens.usedAt, familyId: refreshTokens.familyId })
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, oldHash))
    .limit(1);
  console.log(`c) refresh: new_refresh=issued old_used_at_set=${oldRow?.usedAt instanceof Date}`);

  // d) reuse OLD refresh token -> 401 and whole family revoked
  let reuseStatus = 0;
  try {
    await authService.refresh(login.refreshToken);
  } catch (error) {
    reuseStatus = (error as { status?: number }).status ?? 0;
  }
  const familyRows = oldRow
    ? await db.select({ revokedAt: refreshTokens.revokedAt }).from(refreshTokens).where(eq(refreshTokens.familyId, oldRow.familyId))
    : [];
  const revokedCount = familyRows.filter((r) => r.revokedAt instanceof Date).length;
  console.log(`d) reuse_old_refresh: status=${reuseStatus} family_revoked_count=${revokedCount} family_size=${familyRows.length}`);

  // e) login on second device, logout-all, second refresh fails
  const device2 = await authService.login(email, password);
  await authService.logoutAll(signup.user.id);
  let afterLogoutAll = 0;
  try {
    await authService.refresh(device2.refreshToken);
  } catch (error) {
    afterLogoutAll = (error as { status?: number }).status ?? 0;
  }
  console.log(`e) logout_all: second_device_refresh_status=${afterLogoutAll}`);

  // f) promote user to admin and verify role via service load (DB role source)
  await db.update(users).set({ role: "admin", updatedAt: new Date() }).where(eq(users.id, signup.user.id));
  const promoted = await authService.loadUserById(signup.user.id);
  console.log(`f) promote_check: role=${promoted?.role ?? "missing"} (GET /me would return this role)`);

  // bonus: duplicate signup gives 409 EMAIL_TAKEN
  try {
    await authService.signup(email, password);
  } catch (error) {
    const code = (error as { code?: string }).code;
    const status = (error as { status?: number }).status;
    console.log(`extra) duplicate_signup: status=${status} code=${code}`);
  }

  // cleanup proof rows
  await db.delete(users).where(eq(users.id, signup.user.id));
  console.log("cleanup: proof user deleted");
}

main()
  .catch((error: unknown) => {
    logDatabaseError("database_error", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool().catch(() => undefined);
    await closeRedis().catch(() => undefined);
  });
