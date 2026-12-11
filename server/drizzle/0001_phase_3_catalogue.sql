CREATE TYPE "public"."seat_type" AS ENUM('standard', 'wheelchair');--> statement-breakpoint
CREATE TYPE "public"."showtime_status" AS ENUM('scheduled', 'cancelled');--> statement-breakpoint
CREATE TABLE "cinemas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"area" text NOT NULL,
	"address" text NOT NULL,
	CONSTRAINT "cinemas_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "movies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tmdb_id" integer NOT NULL,
	"title" text NOT NULL,
	"poster_url" text,
	"backdrop_url" text,
	"runtime_minutes" integer,
	"rating" numeric(3, 1),
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movies_tmdb_id_unique" UNIQUE("tmdb_id")
);
--> statement-breakpoint
CREATE TABLE "screens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cinema_id" uuid NOT NULL,
	"name" text NOT NULL,
	"rows" integer NOT NULL,
	"cols" integer NOT NULL,
	CONSTRAINT "screens_cinema_id_name_unique" UNIQUE("cinema_id","name")
);
--> statement-breakpoint
CREATE TABLE "seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"screen_id" uuid NOT NULL,
	"row_label" text NOT NULL,
	"seat_number" integer NOT NULL,
	"grid_row" integer NOT NULL,
	"grid_col" integer NOT NULL,
	"type" "seat_type" DEFAULT 'standard' NOT NULL,
	CONSTRAINT "seats_screen_id_row_label_seat_number_unique" UNIQUE("screen_id","row_label","seat_number"),
	CONSTRAINT "seats_screen_id_grid_row_grid_col_unique" UNIQUE("screen_id","grid_row","grid_col")
);
--> statement-breakpoint
CREATE TABLE "showtimes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movie_id" uuid NOT NULL,
	"screen_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"price_cents" integer NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"status" "showtime_status" DEFAULT 'scheduled' NOT NULL,
	CONSTRAINT "showtimes_screen_id_starts_at_unique" UNIQUE("screen_id","starts_at"),
	CONSTRAINT "showtimes_price_cents_positive_check" CHECK ("showtimes"."price_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "screens" ADD CONSTRAINT "screens_cinema_id_cinemas_id_fk" FOREIGN KEY ("cinema_id") REFERENCES "public"."cinemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "showtimes" ADD CONSTRAINT "showtimes_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "showtimes" ADD CONSTRAINT "showtimes_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "showtimes_movie_id_starts_at_idx" ON "showtimes" USING btree ("movie_id","starts_at");--> statement-breakpoint
CREATE INDEX "showtimes_screen_id_starts_at_idx" ON "showtimes" USING btree ("screen_id","starts_at");