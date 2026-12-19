import { and, desc, eq, gte, inArray, lt, or, type SQL } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import {
  cinemas,
  movies,
  orderSeats,
  orders,
  screens,
  seats,
  showtimes,
} from "../../db/schema.js";
import type {
  TicketOrderStatus,
  TicketRecord,
  TicketSeat,
  TicketShowtime,
  TicketsRepository,
} from "./types.js";

const ticketStatuses: readonly TicketOrderStatus[] = ["paid", "refund_pending", "refunded"];

interface TicketJoinRow {
  orderId: string;
  status: string;
  totalCents: number;
  currency: string;
  createdAt: Date;
  showtimeId: string;
  startsAt: Date;
  showtimeStatus: "scheduled" | "cancelled";
  movieTitle: string;
  posterUrl: string | null;
  cinemaName: string;
  cinemaArea: string;
  screenName: string;
}

function toTicketRecord(row: TicketJoinRow, seatRows: readonly TicketSeat[]): TicketRecord {
  const showtime: TicketShowtime = {
    id: row.showtimeId,
    startsAt: row.startsAt,
    status: row.showtimeStatus,
    movieTitle: row.movieTitle,
    posterUrl: row.posterUrl,
    cinemaName: row.cinemaName,
    cinemaArea: row.cinemaArea,
    screenName: row.screenName,
  };
  return {
    orderId: row.orderId,
    status: row.status as TicketOrderStatus,
    totalCents: row.totalCents,
    currency: row.currency,
    createdAt: row.createdAt,
    seats: [...seatRows],
    showtime,
  };
}

export function createTicketsRepository(db: Database): TicketsRepository {
  async function loadRows(where: SQL, limit: number): Promise<TicketJoinRow[]> {
    return db
      .select({
        orderId: orders.id,
        status: orders.status,
        totalCents: orders.totalCents,
        currency: orders.currency,
        createdAt: orders.createdAt,
        showtimeId: showtimes.id,
        startsAt: showtimes.startsAt,
        showtimeStatus: showtimes.status,
        movieTitle: movies.title,
        posterUrl: movies.posterUrl,
        cinemaName: cinemas.name,
        cinemaArea: cinemas.area,
        screenName: screens.name,
      })
      .from(orders)
      .innerJoin(showtimes, eq(orders.showtimeId, showtimes.id))
      .innerJoin(movies, eq(showtimes.movieId, movies.id))
      .innerJoin(screens, eq(showtimes.screenId, screens.id))
      .innerJoin(cinemas, eq(screens.cinemaId, cinemas.id))
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(limit);
  }

  async function loadSeats(orderIds: readonly string[]): Promise<Map<string, TicketSeat[]>> {
    const result = new Map<string, TicketSeat[]>();
    if (orderIds.length === 0) {
      return result;
    }
    const rows = await db
      .select({
        orderId: orderSeats.orderId,
        id: seats.id,
        rowLabel: seats.rowLabel,
        seatNumber: seats.seatNumber,
      })
      .from(orderSeats)
      .innerJoin(seats, eq(orderSeats.seatId, seats.id))
      .where(inArray(orderSeats.orderId, [...orderIds]));
    for (const row of rows) {
      const existing = result.get(row.orderId) ?? [];
      existing.push({ id: row.id, rowLabel: row.rowLabel, seatNumber: row.seatNumber });
      result.set(row.orderId, existing);
    }
    return result;
  }

  return {
    async listForUser(input) {
      const timeCondition =
        input.when === "upcoming"
          ? gte(showtimes.startsAt, input.now)
          : lt(showtimes.startsAt, input.now);
      const cursorCondition =
        input.cursor === undefined
          ? undefined
          : or(
              lt(orders.createdAt, input.cursor.createdAt),
              and(
                eq(orders.createdAt, input.cursor.createdAt),
                lt(orders.id, input.cursor.id),
              ),
            );
      const where = and(
        eq(orders.userId, input.userId),
        inArray(orders.status, [...ticketStatuses]),
        timeCondition,
      );
      if (where === undefined) {
        return [];
      }
      const combinedWhere = cursorCondition === undefined ? where : and(where, cursorCondition);
      if (combinedWhere === undefined) {
        return [];
      }
      const rows = await loadRows(combinedWhere, input.limit + 1);
      const seatMap = await loadSeats(rows.map((row) => row.orderId));
      return rows.map((row) => toTicketRecord(row, seatMap.get(row.orderId) ?? []));
    },

    async findById(orderId) {
      const rows = await loadRows(eq(orders.id, orderId), 1);
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      const seatMap = await loadSeats([orderId]);
      return toTicketRecord(row, seatMap.get(orderId) ?? []);
    },
  };
}
