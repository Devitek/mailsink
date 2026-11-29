ALTER TYPE "public"."event_type" ADD VALUE 'scheduled';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'canceled';--> statement-breakpoint
ALTER TYPE "public"."webhook_event" ADD VALUE 'email.scheduled';--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "canceled_at" timestamp with time zone;