ALTER TYPE "public"."ledger_kind" ADD VALUE 'offplatform_void' BEFORE 'refund';--> statement-breakpoint
CREATE TABLE "offplatform_sale_voids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"note" text NOT NULL,
	"voided_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offplatform_sale_voids_has_note" CHECK (length(trim("offplatform_sale_voids"."note")) > 0)
);
--> statement-breakpoint
ALTER TABLE "offplatform_sale_voids" ADD CONSTRAINT "offplatform_sale_voids_sale_id_offplatform_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."offplatform_sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offplatform_sale_voids" ADD CONSTRAINT "offplatform_sale_voids_voided_by_user_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offplatform_sale_voids_sale_uq" ON "offplatform_sale_voids" USING btree ("sale_id");--> statement-breakpoint
CREATE TRIGGER offplatform_sale_voids_append_only
  BEFORE UPDATE OR DELETE ON "offplatform_sale_voids"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
