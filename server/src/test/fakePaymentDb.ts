import type { Database } from "../db/client.js";
import {
  bookings,
  ledgerEntries,
  movies,
  orderSeats,
  orders,
  screens,
  showtimes,
  webhookEvents,
} from "../db/schema.js";

type Table = unknown;

interface FakeOrderRow {
  id: string;
  userId: string;
  showtimeId: string;
  status: string;
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  providerTxId: string | null;
  holdExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface FakeOrderSeatRow {
  orderId: string;
  seatId: string;
}

interface FakeBookingRow {
  id: string;
  orderId: string;
  showtimeId: string;
  seatId: string;
  userId: string;
}

interface FakeLedgerRow {
  id: string;
  orderId: string;
  type: "charge" | "refund";
  amountCents: number;
  currency: string;
  providerRef: string | null;
  idempotencyRef: string | null;
  createdAt: Date;
}

interface FakeEventRow {
  eventId: string;
  provider: string;
  payload: unknown;
  receivedAt: Date;
  processedAt: Date | null;
}

interface FakeShowtimeRow {
  id: string;
  movieId: string;
  screenId: string;
  startsAt: Date;
  priceCents: number;
  currency: string;
  status: string;
}

interface FakeScreenRow {
  id: string;
  cinemaId: string;
  name: string;
  rows: number;
  cols: number;
}

interface FakeMovieRow {
  id: string;
  tmdbId: number;
  title: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  runtimeMinutes: number | null;
  rating: string | null;
  syncedAt: Date;
}

interface FakeState {
  orders: FakeOrderRow[];
  orderSeats: FakeOrderSeatRow[];
  bookings: FakeBookingRow[];
  ledgerEntries: FakeLedgerRow[];
  webhookEvents: FakeEventRow[];
  showtimes: FakeShowtimeRow[];
  screens: FakeScreenRow[];
  movies: FakeMovieRow[];
}

function cloneState(state: FakeState): FakeState {
  return structuredClone(state);
}

export interface FakePaymentDb {
  db: Database;
  state: FakeState;
  transactionRollbacks: number;
  failOnBookingInsert: boolean;
}

export function createFakePaymentDb(initial?: {
  orders?: Partial<FakeOrderRow>[];
  orderSeats?: FakeOrderSeatRow[];
  webhookEvents?: FakeEventRow[];
  showtimes?: Partial<FakeShowtimeRow>[];
  screens?: Partial<FakeScreenRow>[];
  movies?: Partial<FakeMovieRow>[];
}): FakePaymentDb {
  const format: FakePaymentDb = {
    db: undefined as unknown as Database,
    state: {
      orders: (initial?.orders ?? []).map((order) => ({
        id: order.id ?? "order-1",
        userId: order.userId ?? "user-1",
        showtimeId: order.showtimeId ?? "showtime-1",
        status: order.status ?? "pending_payment",
        subtotalCents: order.subtotalCents ?? 1000,
        serviceFeeCents: order.serviceFeeCents ?? 80,
        totalCents: order.totalCents ?? 1080,
        currency: order.currency ?? "USD",
        providerTxId: order.providerTxId ?? null,
        holdExpiresAt: order.holdExpiresAt ?? new Date("2026-12-31T09:10:00.000Z"),
        createdAt: order.createdAt ?? new Date("2026-12-31T09:00:00.000Z"),
        updatedAt: order.updatedAt ?? new Date("2026-12-31T09:00:00.000Z"),
      })),
      orderSeats: initial?.orderSeats ?? [],
      bookings: [],
      ledgerEntries: [],
      webhookEvents: initial?.webhookEvents ?? [],
      showtimes: (initial?.showtimes ?? []).map((showtime) => ({
        id: showtime.id ?? "showtime-1",
        movieId: showtime.movieId ?? "movie-1",
        screenId: showtime.screenId ?? "screen-1",
        startsAt: showtime.startsAt ?? new Date("2026-12-31T12:00:00.000Z"),
        priceCents: showtime.priceCents ?? 1000,
        currency: showtime.currency ?? "USD",
        status: showtime.status ?? "scheduled",
      })),
      screens: (initial?.screens ?? []).map((screen) => ({
        id: screen.id ?? "screen-1",
        cinemaId: screen.cinemaId ?? "cinema-1",
        name: screen.name ?? "Screen 1",
        rows: screen.rows ?? 1,
        cols: screen.cols ?? 2,
      })),
      movies: (initial?.movies ?? []).map((movie) => ({
        id: movie.id ?? "movie-1",
        tmdbId: movie.tmdbId ?? 12345,
        title: movie.title ?? "Test film",
        posterUrl: movie.posterUrl ?? null,
        backdropUrl: movie.backdropUrl ?? null,
        runtimeMinutes: movie.runtimeMinutes ?? 100,
        rating: movie.rating ?? null,
        syncedAt: movie.syncedAt ?? new Date("2026-12-31T08:00:00.000Z"),
      })),
    },
    transactionRollbacks: 0,
    failOnBookingInsert: false,
  };

  let idCounter = 0;
  const nextId = () => `fake-id-${(idCounter += 1)}`;

  const rowsFor = (table: unknown): Record<string, unknown>[] => {
    if (table === orders) {
      return format.state.orders.map((row) => ({ ...row }));
    }
    if (table === orderSeats) {
      return format.state.orderSeats.map((row, index) => ({
        ...row,
        id: row.seatId,
        rowLabel: "A",
        seatNumber: index + 1,
      }));
    }
    if (table === bookings) {
      return format.state.bookings.map((row) => ({ ...row }));
    }
    if (table === ledgerEntries) {
      return format.state.ledgerEntries.map((row) => ({ ...row }));
    }
    if (table === webhookEvents) {
      return format.state.webhookEvents.map((row) => ({ ...row }));
    }
    if (table === showtimes) {
      return format.state.showtimes.map((row) => ({ ...row }));
    }
    if (table === screens) {
      return format.state.screens.map((row) => ({ ...row }));
    }
    if (table === movies) {
      return format.state.movies.map((row) => ({ ...row }));
    }
    return [];
  };

  function camel(name: string): string {
    return name.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  }

  function chunkText(chunk: unknown): string {
    if (typeof chunk === "string") return chunk;
    if (chunk !== null && typeof chunk === "object" && "value" in chunk) {
      const value = (chunk as { value?: unknown }).value;
      if (Array.isArray(value) && value.every((part) => typeof part === "string")) {
        return value.join("");
      }
    }
    return "";
  }

  function evaluateCondition(condition: unknown, row: Record<string, unknown>): boolean {
    if (condition === undefined || condition === null) return true;
    if (typeof condition !== "object") return true;
    const chunks = (condition as { queryChunks?: unknown[] }).queryChunks;
    if (!Array.isArray(chunks)) return true;

    const nested = chunks.filter(
      (chunk) =>
        chunk !== null &&
        typeof chunk === "object" &&
        Array.isArray((chunk as { queryChunks?: unknown }).queryChunks),
    );
    if (nested.length > 0) {
      let operator: "and" | "or" = "and";
      let result: boolean | undefined;
      for (const chunk of chunks) {
        if (
          chunk !== null &&
          typeof chunk === "object" &&
          Array.isArray((chunk as { queryChunks?: unknown }).queryChunks)
        ) {
          const value = evaluateCondition(chunk, row);
          result = result === undefined ? value : operator === "and" ? result && value : result || value;
        } else {
          const text = chunkText(chunk).toLowerCase();
          if (text.includes(" or ")) operator = "or";
          else if (text.includes(" and ")) operator = "and";
        }
      }
      return result ?? true;
    }

    const text = chunks.map(chunkText).join("").toLowerCase();
    const columnChunk = chunks.find(
      (chunk) =>
        chunk !== null &&
        typeof chunk === "object" &&
        "name" in chunk &&
        "table" in chunk &&
        typeof (chunk as { name?: unknown }).name === "string",
    );
    if (columnChunk === undefined) return true;
    const columnName = camel((columnChunk as { name: string }).name);
    const value = row[columnName];

    if (text.includes("is not null")) return value !== null && value !== undefined;
    if (text.includes("is null")) return value === null || value === undefined;
    if (text.includes(" in ")) {
      const params: unknown[] = [];
      for (const chunk of chunks) {
        if (Array.isArray(chunk)) {
          for (const item of chunk) {
            if (item !== null && typeof item === "object" && "value" in item) {
              params.push((item as { value: unknown }).value);
            }
          }
        } else if (
          chunk !== null &&
          typeof chunk === "object" &&
          "value" in chunk &&
          !Array.isArray((chunk as { value?: unknown }).value)
        ) {
          params.push((chunk as { value: unknown }).value);
        }
      }
      return params.includes(value);
    }
    const params = chunks
      .filter(
        (chunk) =>
          chunk !== null &&
          typeof chunk === "object" &&
          "value" in chunk &&
          !Array.isArray((chunk as { value?: unknown }).value),
      )
      .map((chunk) => (chunk as { value: unknown }).value);
    if (text.includes(" = ") && params.length > 0) return value === params[0];
    if (text.includes(" < ") && params.length > 0) return Number(value) < Number(params[0]);
    if (text.includes(" > ") && params.length > 0) return Number(value) > Number(params[0]);
    return true;
  }

  function projectRow(
    row: Record<string, unknown>,
    fields: unknown,
  ): Record<string, unknown> {
    if (
      fields === undefined ||
      fields === null ||
      typeof fields !== "object" ||
      Array.isArray(fields)
    ) {
      return row;
    }
    const projected: Record<string, unknown> = {};
    for (const [alias, column] of Object.entries(fields as Record<string, unknown>)) {
      if (
        column !== null &&
        typeof column === "object" &&
        "name" in column &&
        typeof (column as { name?: unknown }).name === "string"
      ) {
        projected[alias] = row[camel((column as { name: string }).name)];
      }
    }
    return Object.keys(projected).length > 0 ? projected : row;
  }

  function makeSelectBuilder(fields: unknown): Record<string, unknown> {
    let table: Table = undefined;
    let condition: unknown = undefined;
    const rows = () =>
      rowsFor(table)
        .filter((row) => evaluateCondition(condition, row))
        .map((row) => projectRow(row, fields));
    const builder: Record<string, unknown> = {
      from(nextTable: Table) {
        table = nextTable;
        return builder;
      },
      innerJoin() {
        return builder;
      },
      where(nextCondition: unknown) {
        condition = nextCondition;
        return builder;
      },
      limit() {
        return Promise.resolve(rows());
      },
      orderBy() {
        return builder;
      },
      then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
        try {
          resolve(rows());
        } catch (error) {
          reject?.(error);
        }
      },
    };
    return builder;
  }

  function applyUpdate(
    table: Table,
    values: Record<string, unknown>,
    condition: unknown,
  ): Record<string, unknown>[] {
    if (table === orders) {
      const updated: Record<string, unknown>[] = [];
      for (const row of format.state.orders) {
        if (!evaluateCondition(condition, row as unknown as Record<string, unknown>)) continue;
        Object.assign(row, values);
        row.updatedAt = new Date();
        updated.push({ ...row });
      }
      return updated;
    }
    if (table === webhookEvents) {
      const updated: Record<string, unknown>[] = [];
      for (const row of format.state.webhookEvents) {
        if (!evaluateCondition(condition, row as unknown as Record<string, unknown>)) continue;
        Object.assign(row, values);
        updated.push({ ...row });
      }
      return updated;
    }
    if (table === showtimes) {
      const updated: Record<string, unknown>[] = [];
      for (const row of format.state.showtimes) {
        if (!evaluateCondition(condition, row as unknown as Record<string, unknown>)) continue;
        Object.assign(row, values);
        updated.push({ ...row });
      }
      return updated;
    }
    return [];
  }

  function makeUpdateBuilder(table: Table): Record<string, unknown> {
    let values: Record<string, unknown> = {};
    let condition: unknown = undefined;
    let applied = false;
    let updatedRows: Record<string, unknown>[] = [];
    const builder: Record<string, unknown> = {
      set(nextValues: Record<string, unknown>) {
        values = nextValues;
        return builder;
      },
      where(nextCondition: unknown) {
        condition = nextCondition;
        return builder;
      },
      returning() {
        if (!applied) {
          applied = true;
          updatedRows = applyUpdate(table, values, condition);
        }
        return Promise.resolve(updatedRows);
      },
      then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
        try {
          if (!applied) {
            applied = true;
            updatedRows = applyUpdate(table, values, condition);
          }
          resolve(undefined);
        } catch (error) {
          reject?.(error);
        }
      },
    };
    return builder;
  }

  function applyInsert(
    table: Table,
    rows: Record<string, unknown>[],
    ignoreConflict: boolean,
  ): Record<string, unknown>[] {
    if (table === orders) {
      const inserted: Record<string, unknown>[] = [];
      for (const row of rows) {
        const order: FakeOrderRow = {
          id: String(row.id ?? nextId()),
          userId: String(row.userId),
          showtimeId: String(row.showtimeId),
          status: String(row.status ?? "pending_payment"),
          subtotalCents: Number(row.subtotalCents ?? 0),
          serviceFeeCents: Number(row.serviceFeeCents ?? 0),
          totalCents: Number(row.totalCents ?? 0),
          currency: String(row.currency ?? "USD"),
          providerTxId:
            typeof row.providerTxId === "string" ? row.providerTxId : null,
          holdExpiresAt:
            row.holdExpiresAt instanceof Date
              ? row.holdExpiresAt
              : new Date("2026-12-31T09:10:00.000Z"),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        format.state.orders.push(order);
        inserted.push({ ...order });
      }
      return inserted;
    }
    if (table === orderSeats) {
      const inserted: Record<string, unknown>[] = [];
      for (const row of rows) {
        const orderSeat = {
          orderId: String(row.orderId),
          seatId: String(row.seatId),
        };
        format.state.orderSeats.push(orderSeat);
        inserted.push({ ...orderSeat });
      }
      return inserted;
    }
    if (table === bookings) {
      if (format.failOnBookingInsert) {
        const error = new Error("duplicate key value violates unique constraint") as Error & {
          cause: unknown;
        };
        error.cause = {
          name: "error",
          code: "23505",
          constraint: "bookings_showtime_seat_unique",
          table: "bookings",
          severity: "ERROR",
          schema: "public",
        };
        throw error;
      }
      const inserted: Record<string, unknown>[] = [];
      for (const row of rows) {
        const booking = {
          id: nextId(),
          orderId: String(row.orderId),
          showtimeId: String(row.showtimeId),
          seatId: String(row.seatId),
          userId: String(row.userId),
        };
        format.state.bookings.push(booking);
        inserted.push({ ...booking });
      }
      return inserted;
    }
    if (table === ledgerEntries) {
      const inserted: Record<string, unknown>[] = [];
      for (const row of rows) {
        const idempotencyRef =
          typeof row.idempotencyRef === "string" ? row.idempotencyRef : null;
        const exists =
          idempotencyRef !== null &&
          format.state.ledgerEntries.some((entry) => entry.idempotencyRef === idempotencyRef);
        if (exists) {
          if (ignoreConflict) continue;
          throw new Error("duplicate ledger idempotency reference");
        }
        const entry: FakeLedgerRow = {
          id: nextId(),
          orderId: String(row.orderId),
          type: row.type === "refund" ? "refund" : "charge",
          amountCents: Number(row.amountCents),
          currency: String(row.currency),
          providerRef: typeof row.providerRef === "string" ? row.providerRef : null,
          idempotencyRef,
          createdAt: new Date(),
        };
        format.state.ledgerEntries.push(entry);
        inserted.push({ ...entry });
      }
      return inserted;
    }
    if (table === webhookEvents) {
      const inserted: Record<string, unknown>[] = [];
      for (const row of rows) {
        const eventId = String(row.eventId);
        if (format.state.webhookEvents.some((event) => event.eventId === eventId)) {
          throw Object.assign(new Error("duplicate event"), {
            cause: { code: "23505", constraint: "webhook_events_pkey", table: "webhook_events" },
          });
        }
        const event: FakeEventRow = {
          eventId,
          provider: String(row.provider),
          payload: row.payload,
          receivedAt: new Date(),
          processedAt: null,
        };
        format.state.webhookEvents.push(event);
        inserted.push({ ...event });
      }
      return inserted;
    }
    return [];
  }

  function makeInsertBuilder(table: Table): Record<string, unknown> {
    let rows: Record<string, unknown>[] = [];
    let ignoreConflict = false;
    let applied = false;
    let inserted: Record<string, unknown>[] = [];
    const builder: Record<string, unknown> = {
      values(nextRows: Record<string, unknown> | Record<string, unknown>[]) {
        rows = Array.isArray(nextRows) ? nextRows : [nextRows];
        return builder;
      },
      onConflictDoNothing() {
        ignoreConflict = true;
        return builder;
      },
      returning() {
        if (!applied) {
          applied = true;
          inserted = applyInsert(table, rows, ignoreConflict);
        }
        return Promise.resolve(inserted);
      },
      then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
        try {
          if (!applied) {
            applied = true;
            inserted = applyInsert(table, rows, ignoreConflict);
          }
          resolve(undefined);
        } catch (error) {
          reject?.(error);
        }
      },
    };
    return builder;
  }

  const database = {
    select(fields?: unknown) {
      return makeSelectBuilder(fields);
    },
    update(table: Table) {
      return makeUpdateBuilder(table);
    },
    insert(table: Table) {
      return makeInsertBuilder(table);
    },
    async transaction<T>(work: (tx: unknown) => Promise<T>): Promise<T> {
      const snapshot = cloneState(format.state);
      try {
        return await work(database);
      } catch (error) {
        format.state = snapshot;
        format.transactionRollbacks += 1;
        throw error;
      }
    },
  };

  format.db = database as unknown as Database;
  return format;
}
