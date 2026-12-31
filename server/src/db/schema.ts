import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["customer", "admin"]);
export const seatTypeEnum = pgEnum("seat_type", ["standard", "wheelchair"]);
export const showtimeStatusEnum = pgEnum("showtime_status", [
  "scheduled",
  "cancelled",
]);
export const orderStatusEnum = pgEnum("order_status", [
  "pending_payment",
  "paid",
  "failed",
  "expired",
  "refund_pending",
  "refunded",
]);
export const ledgerEntryTypeEnum = pgEnum("ledger_entry_type", ["charge", "refund"]);
export const idempotencyKeyStatusEnum = pgEnum("idempotency_key_status", [
  "in_progress",
  "completed",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("customer"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("users_email_lowercase_check", sql`${table.email} = lower(${table.email})`),
  ],
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("refresh_tokens_user_id_idx").on(table.userId),
    index("refresh_tokens_family_id_idx").on(table.familyId),
  ],
);

export const movies = pgTable("movies", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  tmdbId: integer("tmdb_id").notNull().unique(),
  title: text("title").notNull(),
  posterUrl: text("poster_url"),
  backdropUrl: text("backdrop_url"),
  runtimeMinutes: integer("runtime_minutes"),
  rating: numeric("rating", { precision: 3, scale: 1 }),
  syncedAt: timestamp("synced_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const cinemas = pgTable("cinemas", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  area: text("area").notNull(),
  address: text("address").notNull(),
});

export const screens = pgTable(
  "screens",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    cinemaId: uuid("cinema_id")
      .notNull()
      .references(() => cinemas.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rows: integer("rows").notNull(),
    cols: integer("cols").notNull(),
  },
  (table) => [unique("screens_cinema_id_name_unique").on(table.cinemaId, table.name)],
);

export const seats = pgTable(
  "seats",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    screenId: uuid("screen_id")
      .notNull()
      .references(() => screens.id, { onDelete: "cascade" }),
    rowLabel: text("row_label").notNull(),
    seatNumber: integer("seat_number").notNull(),
    gridRow: integer("grid_row").notNull(),
    gridCol: integer("grid_col").notNull(),
    type: seatTypeEnum("type").notNull().default("standard"),
  },
  (table) => [
    unique("seats_screen_id_row_label_seat_number_unique").on(
      table.screenId,
      table.rowLabel,
      table.seatNumber,
    ),
    unique("seats_screen_id_grid_row_grid_col_unique").on(
      table.screenId,
      table.gridRow,
      table.gridCol,
    ),
  ],
);

export const showtimes = pgTable(
  "showtimes",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    screenId: uuid("screen_id")
      .notNull()
      .references(() => screens.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    status: showtimeStatusEnum("status").notNull().default("scheduled"),
  },
  (table) => [
    unique("showtimes_screen_id_starts_at_unique").on(table.screenId, table.startsAt),
    index("showtimes_movie_id_starts_at_idx").on(table.movieId, table.startsAt),
    index("showtimes_screen_id_starts_at_idx").on(table.screenId, table.startsAt),
    check("showtimes_price_cents_positive_check", sql`${table.priceCents} > 0`),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    showtimeId: uuid("showtime_id")
      .notNull()
      .references(() => showtimes.id, { onDelete: "cascade" }),
    status: orderStatusEnum("status").notNull().default("pending_payment"),
    subtotalCents: integer("subtotal_cents").notNull(),
    serviceFeeCents: integer("service_fee_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    providerTxId: text("provider_tx_id"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("orders_user_id_created_at_idx").on(table.userId, table.createdAt.desc()),
    index("orders_status_hold_expires_at_idx").on(table.status, table.holdExpiresAt),
    uniqueIndex("orders_provider_tx_id_unique")
      .on(table.providerTxId)
      .where(sql`${table.providerTxId} is not null`),
    check("orders_subtotal_cents_non_negative_check", sql`${table.subtotalCents} >= 0`),
    check(
      "orders_service_fee_cents_non_negative_check",
      sql`${table.serviceFeeCents} >= 0`,
    ),
    check("orders_total_cents_non_negative_check", sql`${table.totalCents} >= 0`),
  ],
);

export const orderSeats = pgTable(
  "order_seats",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    seatId: uuid("seat_id")
      .notNull()
      .references(() => seats.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.orderId, table.seatId] })],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    showtimeId: uuid("showtime_id")
      .notNull()
      .references(() => showtimes.id, { onDelete: "cascade" }),
    seatId: uuid("seat_id")
      .notNull()
      .references(() => seats.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("bookings_showtime_seat_unique").on(table.showtimeId, table.seatId),
    index("bookings_showtime_id_idx").on(table.showtimeId),
    index("bookings_user_id_created_at_idx").on(table.userId, table.createdAt.desc()),
  ],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: ledgerEntryTypeEnum("type").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    providerRef: text("provider_ref"),
    idempotencyRef: text("idempotency_ref"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ledger_entries_idempotency_ref_unique")
      .on(table.idempotencyRef)
      .where(sql`${table.idempotencyRef} is not null`),
    index("ledger_entries_order_id_created_at_idx").on(table.orderId, table.createdAt),
    check(
      "ledger_entries_charge_positive_check",
      sql`${table.type} <> 'charge' OR ${table.amountCents} > 0`,
    ),
    check(
      "ledger_entries_refund_negative_check",
      sql`${table.type} <> 'refund' OR ${table.amountCents} < 0`,
    ),
  ],
);

export const webhookEvents = pgTable("webhook_events", {
  eventId: text("event_id").primaryKey(),
  provider: text("provider").notNull(),
  payload: jsonb("payload").$type<unknown>().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
});

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: idempotencyKeyStatusEnum("status").notNull(),
    responseStatus: integer("response_status"),
    responseBody: jsonb("response_body").$type<unknown>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })],
);

export const PAYMENT_LOG_EVENTS = [
  "CHECKOUT_INITIATED",
  "CHECKOUT_PROVIDER_ERROR",
  "ORDER_CANCELLED_BY_USER",
  "ORDER_EXPIRED",
  "WEBHOOK_RECEIVED",
  "WEBHOOK_SIGNATURE_REJECTED",
  "WEBHOOK_DUPLICATE",
  "VERIFICATION_ATTEMPTED",
  "VERIFICATION_FAILED",
  "PAYMENT_CONFIRMED",
  "LATE_PAYMENT_HONOURED",
  "LATE_PAYMENT_REFUND_QUEUED",
  "PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED",
  "PAYMENT_NEEDS_REVIEW",
  "SHOWTIME_CANCELLED_REFUND_QUEUED",
  "REFUND_REQUESTED",
  "REFUND_ACCEPTED",
  "REFUND_REJECTED",
  "REFUND_STUCK",
] as const;

export const PAYMENT_LOG_ACTOR_TYPES = ["user", "system", "provider", "admin"] as const;

export const paymentLogs = pgTable(
  "payment_logs",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    orderId: uuid("order_id").references(() => orders.id),
    txRef: text("tx_ref"),
    provider: text("provider").notNull().default("flutterwave"),
    providerTxId: text("provider_tx_id"),
    event: text("event").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    amountCents: integer("amount_cents"),
    currency: text("currency"),
    reasonCode: text("reason_code"),
    actorType: text("actor_type").notNull(),
    actorId: uuid("actor_id"),
    requestId: text("request_id"),
    dedupeKey: text("dedupe_key"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("payment_logs_dedupe_key_unique")
      .on(table.dedupeKey)
      .where(sql`${table.dedupeKey} is not null`),
    index("payment_logs_order_id_created_at_idx").on(table.orderId, table.createdAt),
    index("payment_logs_provider_tx_id_idx").on(table.providerTxId),
    index("payment_logs_created_at_idx").on(table.createdAt),
    check(
      "payment_logs_event_check",
      sql`${table.event} in ('CHECKOUT_INITIATED', 'CHECKOUT_PROVIDER_ERROR', 'ORDER_CANCELLED_BY_USER', 'ORDER_EXPIRED', 'WEBHOOK_RECEIVED', 'WEBHOOK_SIGNATURE_REJECTED', 'WEBHOOK_DUPLICATE', 'VERIFICATION_ATTEMPTED', 'VERIFICATION_FAILED', 'PAYMENT_CONFIRMED', 'LATE_PAYMENT_HONOURED', 'LATE_PAYMENT_REFUND_QUEUED', 'PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED', 'PAYMENT_NEEDS_REVIEW', 'SHOWTIME_CANCELLED_REFUND_QUEUED', 'REFUND_REQUESTED', 'REFUND_ACCEPTED', 'REFUND_REJECTED', 'REFUND_STUCK')`,
    ),
    check(
      "payment_logs_actor_type_check",
      sql`${table.actorType} in ('user', 'system', 'provider', 'admin')`,
    ),
  ],
);
