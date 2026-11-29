CREATE TABLE "test_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"email" text NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "custom_id" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "reply_to" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "tag" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "to_field" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "test_sent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "test_contacts" ADD CONSTRAINT "test_contacts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "test_contacts_email_uq" ON "test_contacts" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "templates_custom_uq" ON "templates" USING btree ("workspace_id","custom_id");