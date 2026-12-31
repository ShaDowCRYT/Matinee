import { and, eq, inArray, lt } from "drizzle-orm";

import type { Database } from "../../db/client.js";
import { runInTransaction } from "../../db/transaction.js";
import { bookings, orderSeats, orders, seats, showtimes } from "../../db/schema.js";
import type { PaymentLogService } from "../paymentLogs/types.js";
import type {
  CreateOrderInput,
  ExpirableOrder,
  OrderRecord,
  OrderSeatSummary,
  OrderShowtimeSummary,
  OrderStatus,
  OrdersRepository,
  SeatForOrder,
  ShowtimeForOrder,
} from "./types.js";

function toOrderRecord(
  row: typeof orders.$inferSelect,
  seatIds: readonly string[],
  seatSummaries: readonly OrderSeatSummary[] = [],
  showtime?: OrderShowtimeSummary,
): OrderRecord {
  return {
    id: row.id,
    userId: row.userId,
    showtimeId: row.showtimeId,
    status: row.status as OrderStatus,
    subtotalCents: row.subtotalCents,
    serviceFeeCents: row.serviceFeeCents,
    totalCents: row.totalCents,
    currency: row.currency,
    providerTxId: row.providerTxId,
    holdExpiresAt: row.holdExpiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    seatIds: [...seatIds],
    seats: [...seatSummaries],
    showtime,
  };
}

export function createOrdersRepository(
  db: Database,
  paymentLogs?: PaymentLogService,
): OrdersRepository {
  async function loadSeatIds(orderId: string): Promise<string[]> {
    const rows = await db
      .select({ seatId: orderSeats.seatId })
      .from(orderSeats)
      .where(eq(orderSeats.orderId, orderId));
    return rows.map((row) => row.seatId);
  }

  async function loadSeatSummaries(orderId: string): Promise<OrderSeatSummary[]> {
    return db
      .select({
        id: seats.id,
        rowLabel: seats.rowLabel,
        seatNumber: seats.seatNumber,
      })
      .from(orderSeats)
      .innerJoin(seats, eq(orderSeats.seatId, seats.id))
      .where(eq(orderSeats.orderId, orderId));
  }

  async function loadShowtimeSummary(showtimeId: string): Promise<OrderShowtimeSummary | undefined> {
    const rows = await db
      .select({
        id: showtimes.id,
        screenId: showtimes.screenId,
        startsAt: showtimes.startsAt,
        status: showtimes.status,
      })
      .from(showtimes)
      .where(eq(showtimes.id, showtimeId))
      .limit(1);
    return rows[0];
  }

  return {
    async findShowtime(showtimeId: string): Promise<ShowtimeForOrder | undefined> {
      const rows = await db
        .select({
          id: showtimes.id,
          screenId: showtimes.screenId,
          status: showtimes.status,
          startsAt: showtimes.startsAt,
          priceCents: showtimes.priceCents,
          currency: showtimes.currency,
        })
        .from(showtimes)
        .where(eq(showtimes.id, showtimeId))
        .limit(1);
      return rows[0];
    },

    async findSeats(seatIds: readonly string[]): Promise<SeatForOrder[]> {
      if (seatIds.length === 0) {
        return [];
      }
      return db
        .select({
          id: seats.id,
          screenId: seats.screenId,
          rowLabel: seats.rowLabel,
          seatNumber: seats.seatNumber,
        })
        .from(seats)
        .where(inArray(seats.id, [...seatIds]));
    },

    async listSoldSeatIds(showtimeId: string): Promise<string[]> {
      const rows = await db
        .select({ seatId: bookings.seatId })
        .from(bookings)
        .where(eq(bookings.showtimeId, showtimeId));
      return rows.map((row) => row.seatId);
    },

    async hasOpenOrder(userId: string, showtimeId: string): Promise<boolean> {
      const rows = await db
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.userId, userId),
            eq(orders.showtimeId, showtimeId),
            eq(orders.status, "pending_payment"),
          ),
        )
        .limit(1);
      return rows[0] !== undefined;
    },

    async createOrder(input: CreateOrderInput): Promise<OrderRecord> {
      return runInTransaction(db, async (tx) => {
        const rows = await tx
          .insert(orders)
          .values({
            id: input.id,
            userId: input.userId,
            showtimeId: input.showtimeId,
            status: "pending_payment",
            subtotalCents: input.subtotalCents,
            serviceFeeCents: input.serviceFeeCents,
            totalCents: input.totalCents,
            currency: input.currency,
            holdExpiresAt: input.holdExpiresAt,
          })
          .returning();
        const row = rows[0];
        if (row === undefined) {
          throw new Error("Order insert returned no row");
        }

        await tx.insert(orderSeats).values(
          input.seatIds.map((seatId) => ({
            orderId: input.id,
            seatId,
          })),
        );
        const seatSummaries = await tx
          .select({
            id: seats.id,
            rowLabel: seats.rowLabel,
            seatNumber: seats.seatNumber,
          })
          .from(orderSeats)
          .innerJoin(seats, eq(orderSeats.seatId, seats.id))
          .where(eq(orderSeats.orderId, input.id));
        if (paymentLogs !== undefined) {
          await paymentLogs.write(
            {
              orderId: input.id,
              txRef: input.id,
              event: "CHECKOUT_INITIATED",
              fromStatus: null,
              toStatus: "pending_payment",
              amountCents: input.totalCents,
              currency: input.currency,
              reasonCode: "checkout_created",
              actorType: "user",
              actorId: input.userId,
              requestId: input.requestId ?? null,
              dedupeKey: `checkout-initiated:${input.id}`,
              metadata: { seatCount: input.seatIds.length },
            },
            tx,
          );
        }
        return toOrderRecord(row, input.seatIds, seatSummaries);
      });
    },

    async findOrderForUser(orderId: string, userId: string): Promise<OrderRecord | undefined> {
      const rows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
        .limit(1);
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      const [seatIds, seatSummaries, showtimeSummary] = await Promise.all([
        loadSeatIds(orderId),
        loadSeatSummaries(orderId),
        loadShowtimeSummary(row.showtimeId),
      ]);
      return toOrderRecord(row, seatIds, seatSummaries, showtimeSummary);
    },

    async findOrderById(orderId: string): Promise<OrderRecord | undefined> {
      const rows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      return toOrderRecord(row, await loadSeatIds(orderId));
    },

    async markOrderExpired(orderId: string, now: Date): Promise<OrderRecord | undefined> {
      const rows = await db
        .update(orders)
        .set({ status: "expired", updatedAt: now })
        .where(
          and(
            eq(orders.id, orderId),
            eq(orders.status, "pending_payment"),
            lt(orders.holdExpiresAt, now),
          ),
        )
        .returning();
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      return toOrderRecord(row, await loadSeatIds(orderId));
    },

    async listExpiredPendingOrders(now: Date, limit: number): Promise<ExpirableOrder[]> {
      const rows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.status, "pending_payment"), lt(orders.holdExpiresAt, now)))
        .limit(limit);
      return Promise.all(
        rows.map(async (row) => ({
          id: row.id,
          userId: row.userId,
          showtimeId: row.showtimeId,
          status: row.status as OrderStatus,
          holdExpiresAt: row.holdExpiresAt,
          seatIds: await loadSeatIds(row.id),
        })),
      );
    },

    async markOrderFailed(orderId: string): Promise<OrderRecord | undefined> {
      const rows = await db
        .update(orders)
        .set({ status: "failed", updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.status, "pending_payment")))
        .returning();
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      return toOrderRecord(row, await loadSeatIds(orderId));
    },
  };
}
