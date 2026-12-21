import { eq } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { showtimes } from "../../db/schema.js";
import type { WaitingRoomRepository, ShowtimeForWaitingRoom } from "./types.js";

export function createWaitingRoomRepository(db: Database): WaitingRoomRepository {
  return {
    async findShowtime(showtimeId: string): Promise<ShowtimeForWaitingRoom | undefined> {
      const rows = await db
        .select({ id: showtimes.id, status: showtimes.status, startsAt: showtimes.startsAt })
        .from(showtimes)
        .where(eq(showtimes.id, showtimeId))
        .limit(1);
      return rows[0];
    },
  };
}
