ALTER TYPE "public"."suppression_reason" ADD VALUE 'unsubscribed';--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "disabled_reason" text;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "failing_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "reenabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "paused_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "webhook_retry_scale" double precision;--> statement-breakpoint
-- Hand-written (#190, D310): endpoints disabled before this migration keep an unknown
-- reason; their last update stands for the disable time.
UPDATE "webhook_endpoints" SET "disabled_at" = "updated_at" WHERE NOT "enabled";
