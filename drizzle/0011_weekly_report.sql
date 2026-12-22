CREATE TABLE "report_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"week_start" date NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"recipients" integer DEFAULT 0 NOT NULL,
	"error" text,
	"snapshot" jsonb,
	"triggered_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_sends_kind_valid" CHECK ("report_sends"."kind" IN ('weekly','test')),
	CONSTRAINT "report_sends_status_valid" CHECK ("report_sends"."status" IN ('sent','failed'))
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "report_emails" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "report_sends" ADD CONSTRAINT "report_sends_triggered_by_user_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "report_sends_weekly_sent_uq" ON "report_sends" USING btree ("week_start") WHERE "report_sends"."kind" = 'weekly' AND "report_sends"."status" = 'sent';--> statement-breakpoint
CREATE TRIGGER report_sends_append_only
  BEFORE UPDATE OR DELETE ON "report_sends"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
