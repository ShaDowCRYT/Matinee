import { describe, expect, it } from "vitest";

import { getPostgresErrorCode, isUniqueViolation } from "../../lib/errors.js";

// Real error shape captured from local Postgres on 2026-12-12 by inserting a
// duplicate (showtime_id, seat_id) into bookings. Only the safe fields are kept.
const realUniqueCause = {
  name: "error",
  message:
    'duplicate key value violates unique constraint "bookings_showtime_seat_unique"',
  code: "23505",
  constraint: "bookings_showtime_seat_unique",
  table: "bookings",
  severity: "ERROR",
  schema: "public",
  detail:
    "Key (showtime_id, seat_id)=(86cbd152-e83e-434f-ab94-e02518d3dbf3, 542c0e40-f785-446f-9a21-e8f8241cad12) already exists.",
  routine: "_bt_check_unique",
};

function makeDrizzleWrappedUniqueViolation(): Error & { cause: unknown } {
  const error = new Error(
    'Failed query: insert into "bookings" ("id", "order_id", "showtime_id", "seat_id", "user_id", "created_at") values (default, $1, $2, $3, $4, default)\nparams: cc2b4ace-f925-4e6f-a286-bb17a9e9887d,86cbd152-e83e-434f-ab94-e02518d3dbf3,542c0e40-f785-446f-9a21-e8f8241cad12,6a23f753-64b4-42f6-89c6-a474f0e1506f',
  ) as Error & { cause: unknown };
  error.cause = realUniqueCause;
  return error;
}

describe("bookings unique violation shape", () => {
  it("detects the real Postgres unique violation from a Drizzle-wrapped error", () => {
    const error = makeDrizzleWrappedUniqueViolation();

    expect(isUniqueViolation(error)).toBe(true);
    expect(getPostgresErrorCode(error)).toBe("23505");

    const cause = (error as { cause: Record<string, unknown> }).cause;
    expect(cause.constraint).toBe("bookings_showtime_seat_unique");
    expect(cause.table).toBe("bookings");
    expect(cause.code).toBe("23505");
  });
});
