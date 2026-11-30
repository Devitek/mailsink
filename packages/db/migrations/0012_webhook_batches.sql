ALTER TABLE "webhook_deliveries" ADD COLUMN "batch_id" text;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "batched" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "open_batch_id" text;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "open_batch_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "deliveries_batch_idx" ON "webhook_deliveries" USING btree ("batch_id") WHERE "webhook_deliveries"."batch_id" is not null;