ALTER TYPE "public"."order_status" ADD VALUE 'ordered_from_supplier' BEFORE 'handed_to_courier';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'arrived' BEFORE 'handed_to_courier';--> statement-breakpoint
CREATE TABLE "preorder_campaign_fees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"label" text NOT NULL,
	"amount_fcfa" integer NOT NULL,
	CONSTRAINT "preorder_campaign_fees_amount_nonneg" CHECK ("preorder_campaign_fees"."amount_fcfa" >= 0)
);
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_paid_has_date";--> statement-breakpoint
ALTER TABLE "preorder_campaigns" ADD COLUMN "allow_promo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "supplier_ordered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "arrived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "preorder_campaign_fees" ADD CONSTRAINT "preorder_campaign_fees_campaign_id_preorder_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."preorder_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "preorder_campaign_fees_campaign_idx" ON "preorder_campaign_fees" USING btree ("campaign_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_has_date" CHECK ("orders"."status"::text NOT IN ('paid','ordered_from_supplier','arrived','handed_to_courier','delivered') OR "orders"."paid_at" IS NOT NULL);