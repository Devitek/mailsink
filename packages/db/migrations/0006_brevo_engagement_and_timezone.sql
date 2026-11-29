ALTER TYPE "public"."event_type" ADD VALUE 'proxy_opened';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'unsubscribed';--> statement-breakpoint
ALTER TYPE "public"."webhook_event" ADD VALUE 'email.unique_opened';--> statement-breakpoint
ALTER TYPE "public"."webhook_event" ADD VALUE 'email.proxy_opened';--> statement-breakpoint
ALTER TYPE "public"."webhook_event" ADD VALUE 'email.unique_proxy_opened';--> statement-breakpoint
ALTER TYPE "public"."webhook_event" ADD VALUE 'email.unsubscribed';--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "timezone" SET DEFAULT 'Europe/Paris';--> statement-breakpoint
-- Hand-written (#165, D290): Brevo dates its webhooks in CET/CEST, so Europe/Paris becomes the
-- default. No surface could set the zone before this migration: every 'UTC' row holds the
-- old default and moves to the new one.
UPDATE "workspaces" SET "timezone" = 'Europe/Paris' WHERE "timezone" = 'UTC';
