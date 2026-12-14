import { and, eq } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { bookings, screens, seats, showtimes } from "../../db/schema.js";
import type {
  HoldsRepository,
  SeatForHold,
  SeatLayoutForAvailability,
  ShowtimeForHold,
} from "./types.js";

export function createHoldsRepository(
  db: Database,
  primaryDb: Database = db,
): HoldsRepository {
  return {
    async findShowtime(showtimeId: string): Promise<ShowtimeForHold | undefined> {
      const rows = await db
        .select({
          id: showtimes.id,
          screenId: showtimes.screenId,
          status: showtimes.status,
          startsAt: showtimes.startsAt,
        })
        .from(showtimes)
        .where(eq(showtimes.id, showtimeId))
        .limit(1);
      return rows[0];
    },

    async findSeat(seatId: string): Promise<SeatForHold | undefined> {
      const rows = await db
        .select({ id: seats.id, screenId: seats.screenId })
        .from(seats)
        .where(eq(seats.id, seatId))
        .limit(1);
      return rows[0];
    },

    async isSeatSold(showtimeId: string, seatId: string): Promise<boolean> {
      const rows = await primaryDb
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.showtimeId, showtimeId), eq(bookings.seatId, seatId)))
        .limit(1);
      return rows[0] !== undefined;
    },

    async listSoldSeatIds(showtimeId: string): Promise<string[]> {
      const rows = await primaryDb
        .select({ seatId: bookings.seatId })
        .from(bookings)
        .where(eq(bookings.showtimeId, showtimeId));
      return rows.map((row) => row.seatId);
    },

    async getScreenLayoutForShowtime(
      screenId: string,
    ): Promise<SeatLayoutForAvailability | undefined> {
      const screenRows = await db
        .select({ id: screens.id })
        .from(screens)
        .where(eq(screens.id, screenId))
        .limit(1);
      if (screenRows[0] === undefined) {
        return undefined;
      }

      const seatRows = await db
        .select({ id: seats.id })
        .from(seats)
        .where(eq(seats.screenId, screenId));
      return { seatIds: seatRows.map((row) => row.id) };
    },
  };
}
