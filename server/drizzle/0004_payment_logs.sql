CREATE TABLE "payment_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid,
	"tx_ref" text,
	"provider" text DEFAULT 'flutterwave' NOT NULL,
	"provider_tx_id" text,
	"event" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"amount_cents" integer,
	"currency" text,
	"reason_code" text,
	"actor_type" text NOT NULL,
	"actor_id" uuid,
	"request_id" text,
	"dedupe_key" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_logs_event_check" CHECK ("payment_logs"."event" in ('CHECKOUT_INITIATED', 'CHECKOUT_PROVIDER_ERROR', 'ORDER_CANCELLED_BY_USER', 'ORDER_EXPIRED', 'WEBHOOK_RECEIVED', 'WEBHOOK_SIGNATURE_REJECTED', 'WEBHOOK_DUPLICATE', 'VERIFICATION_ATTEMPTED', 'VERIFICATION_FAILED', 'PAYMENT_CONFIRMED', 'LATE_PAYMENT_HONOURED', 'LATE_PAYMENT_REFUND_QUEUED', 'PAYMENT_ON_FAILED_ORDER_REFUND_QUEUED', 'PAYMENT_NEEDS_REVIEW', 'SHOWTIME_CANCELLED_REFUND_QUEUED', 'REFUND_REQUESTED', 'REFUND_ACCEPTED', 'REFUND_REJECTED', 'REFUND_STUCK')),
	CONSTRAINT "payment_logs_actor_type_check" CHECK ("payment_logs"."actor_type" in ('user', 'system', 'provider', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "payment_logs" ADD CONSTRAINT "payment_logs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_logs_dedupe_key_unique" ON "payment_logs" USING btree ("dedupe_key") WHERE "payment_logs"."dedupe_key" is not null;--> statement-breakpoint
CREATE INDEX "payment_logs_order_id_created_at_idx" ON "payment_logs" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_logs_provider_tx_id_idx" ON "payment_logs" USING btree ("provider_tx_id");--> statement-breakpoint
CREATE INDEX "payment_logs_created_at_idx" ON "payment_logs" USING btree ("created_at");--> statement-breakpoint
-- Copied from server/drizzle/0003_phase_5a_orders.sql (ledger_entries append-only trigger). Changes: table payment_logs and function prevent_payment_logs_mutation.
CREATE OR REPLACE FUNCTION prevent_payment_logs_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	RAISE EXCEPTION 'payment_logs is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER payment_logs_append_only
BEFORE UPDATE OR DELETE ON "payment_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_payment_logs_mutation();
