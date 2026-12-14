import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["customer", "admin"]);
export const seatTypeEnum = pgEnum("seat_type", ["standard", "wheelchair"]);
export const showtimeStatusEnum = pgEnum("showtime_status", [
  "scheduled",
  "cancelled",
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

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    orderId: uuid("order_id").notNull(),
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
