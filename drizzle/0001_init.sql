CREATE TYPE "public"."campaign_status" AS ENUM('draft', 'active', 'closed');--> statement-breakpoint
CREATE TYPE "public"."cancellation_reason" AS ENUM('customer', 'exchange_impossible', 'other');--> statement-breakpoint
CREATE TYPE "public"."fit_indication" AS ENUM('small', 'normal', 'large');--> statement-breakpoint
CREATE TYPE "public"."hidden_reason" AS ENUM('insult', 'off_topic', 'personal_data');--> statement-breakpoint
CREATE TYPE "public"."interrupted_reason" AS ENUM('expired', 'manual', 'abandoned');--> statement-breakpoint
CREATE TYPE "public"."ledger_kind" AS ENUM('sale', 'offplatform_sale', 'refund', 'exchange_adjustment', 'correction');--> statement-breakpoint
CREATE TYPE "public"."order_item_state" AS ENUM('reserved', 'sold', 'released', 'cancelled_returned', 'cancelled_kept', 'exchanged');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending_payment', 'paid', 'handed_to_courier', 'delivered', 'interrupted', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."promo_type" AS ENUM('fixed', 'percent');--> statement-breakpoint
CREATE TYPE "public"."redemption_state" AS ENUM('reserved', 'consumed', 'released');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('published', 'pending', 'rejected', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."sale_channel" AS ENUM('whatsapp', 'instagram', 'shop');--> statement-breakpoint
CREATE TYPE "public"."stock_movement_reason" AS ENUM('initial', 'import', 'adjustment', 'arrival', 'correction');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role" text,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp with time zone,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_role_valid" CHECK ("user"."role" IS NULL OR "user"."role" IN ('admin','flow','accounting'))
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"reservation_hours" integer DEFAULT 12 NOT NULL,
	"max_active_reservations_per_phone" integer DEFAULT 2 NOT NULL,
	"max_orders_per_device_24h" integer DEFAULT 3 NOT NULL,
	"suspect_after_expirations" integer DEFAULT 2 NOT NULL,
	"low_stock_threshold" integer DEFAULT 2 NOT NULL,
	"forbidden_words" text[] DEFAULT ARRAY['arnaque','escroc','faux','contrefaçon']::text[] NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "settings_singleton" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_reservation_hours_pos" CHECK ("settings"."reservation_hours" > 0),
	CONSTRAINT "settings_limits_pos" CHECK ("settings"."max_active_reservations_per_phone" > 0 AND "settings"."max_orders_per_device_24h" > 0 AND "settings"."suspect_after_expirations" > 0 AND "settings"."low_stock_threshold" >= 0)
);
--> statement-breakpoint
CREATE TABLE "brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brands_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "product_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"url" text NOT NULL,
	"public_id" text NOT NULL,
	"position" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_sizes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"size_x10" smallint NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"sold" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_sizes_size_valid" CHECK ("product_sizes"."size_x10" > 0 AND "product_sizes"."size_x10" % 5 = 0),
	CONSTRAINT "product_sizes_stock_nonneg" CHECK ("product_sizes"."stock" >= 0),
	CONSTRAINT "product_sizes_sold_valid" CHECK ("product_sizes"."sold" >= 0 AND "product_sizes"."sold" <= "product_sizes"."stock")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"brand_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"description" text,
	"sale_price_fcfa" integer NOT NULL,
	"purchase_price_fcfa" integer NOT NULL,
	"is_hidden" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"duplicated_from_id" uuid,
	"sold_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_slug_unique" UNIQUE("slug"),
	CONSTRAINT "products_sale_price_pos" CHECK ("products"."sale_price_fcfa" > 0),
	CONSTRAINT "products_purchase_price_nonneg" CHECK ("products"."purchase_price_fcfa" >= 0),
	CONSTRAINT "products_sold_count_nonneg" CHECK ("products"."sold_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_size_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"reason" "stock_movement_reason" NOT NULL,
	"note" text,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_delta_nonzero" CHECK ("stock_movements"."delta" <> 0)
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone_e164" text NOT NULL,
	"blocked_at" timestamp with time zone,
	"blocked_by" text,
	"blocked_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_phone_e164_unique" UNIQUE("phone_e164"),
	CONSTRAINT "customers_phone_e164" CHECK ("customers"."phone_e164" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "customers_block_consistent" CHECK (("customers"."blocked_at" IS NULL) = ("customers"."blocked_by" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "preorder_campaign_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"price_fcfa" integer NOT NULL,
	"purchase_price_fcfa" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "preorder_campaign_products_price_pos" CHECK ("preorder_campaign_products"."price_fcfa" > 0),
	CONSTRAINT "preorder_campaign_products_purchase_nonneg" CHECK ("preorder_campaign_products"."purchase_price_fcfa" >= 0)
);
--> statement-breakpoint
CREATE TABLE "preorder_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "campaign_status" DEFAULT 'draft' NOT NULL,
	"terms" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "preorder_campaigns_slug_unique" UNIQUE("slug"),
	CONSTRAINT "preorder_campaigns_dates" CHECK ("preorder_campaigns"."ends_at" > "preorder_campaigns"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "preorder_quotas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_product_id" uuid NOT NULL,
	"size_x10" smallint NOT NULL,
	"quota" integer NOT NULL,
	"received" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "preorder_quotas_size_valid" CHECK ("preorder_quotas"."size_x10" > 0 AND "preorder_quotas"."size_x10" % 5 = 0),
	CONSTRAINT "preorder_quotas_quota_pos" CHECK ("preorder_quotas"."quota" > 0),
	CONSTRAINT "preorder_quotas_received_nonneg" CHECK ("preorder_quotas"."received" >= 0)
);
--> statement-breakpoint
CREATE TABLE "cost_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid,
	"campaign_product_id" uuid,
	"label" text NOT NULL,
	"amount_fcfa" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cost_lines_one_owner" CHECK (("cost_lines"."product_id" IS NOT NULL)::int + ("cost_lines"."campaign_product_id" IS NOT NULL)::int = 1),
	CONSTRAINT "cost_lines_amount_nonneg" CHECK ("cost_lines"."amount_fcfa" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_cancellations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"reason" "cancellation_reason" NOT NULL,
	"note" text,
	"refund_fcfa" integer NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_cancellations_refund_nonneg" CHECK ("order_cancellations"."refund_fcfa" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_id" text,
	"data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_exchanges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"old_item_id" uuid NOT NULL,
	"new_item_id" uuid NOT NULL,
	"price_diff_fcfa" integer NOT NULL,
	"note" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_size_id" uuid,
	"quota_id" uuid,
	"product_name" text NOT NULL,
	"size_x10" smallint NOT NULL,
	"unit_price_fcfa" integer NOT NULL,
	"unit_cost_fcfa" integer NOT NULL,
	"discount_fcfa" integer DEFAULT 0 NOT NULL,
	"state" "order_item_state" DEFAULT 'reserved' NOT NULL,
	"released_at" timestamp with time zone,
	"released_by" text,
	"replaces_item_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_one_source" CHECK (("order_items"."product_size_id" IS NOT NULL)::int + ("order_items"."quota_id" IS NOT NULL)::int = 1),
	CONSTRAINT "order_items_amounts_valid" CHECK ("order_items"."unit_price_fcfa" > 0 AND "order_items"."unit_cost_fcfa" >= 0 AND "order_items"."discount_fcfa" >= 0 AND "order_items"."discount_fcfa" <= "order_items"."unit_price_fcfa")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"tracking_token" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"device_id" uuid NOT NULL,
	"ip_hash" text,
	"status" "order_status" DEFAULT 'pending_payment' NOT NULL,
	"interrupted_reason" "interrupted_reason",
	"reserved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"subtotal_fcfa" integer NOT NULL,
	"discount_fcfa" integer DEFAULT 0 NOT NULL,
	"total_fcfa" integer NOT NULL,
	"contact_verified_at" timestamp with time zone,
	"contact_verified_by" text,
	"paid_at" timestamp with time zone,
	"paid_by" text,
	"handed_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"delivered_by" text,
	"interrupted_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_reference_unique" UNIQUE("reference"),
	CONSTRAINT "orders_tracking_token_unique" UNIQUE("tracking_token"),
	CONSTRAINT "orders_amounts_valid" CHECK ("orders"."subtotal_fcfa" > 0 AND "orders"."discount_fcfa" >= 0 AND "orders"."discount_fcfa" <= "orders"."subtotal_fcfa" AND "orders"."total_fcfa" = "orders"."subtotal_fcfa" - "orders"."discount_fcfa"),
	CONSTRAINT "orders_expiry_after_reservation" CHECK ("orders"."expires_at" > "orders"."reserved_at"),
	CONSTRAINT "orders_paid_has_date" CHECK ("orders"."status" NOT IN ('paid','handed_to_courier','delivered') OR "orders"."paid_at" IS NOT NULL),
	CONSTRAINT "orders_interrupted_has_reason" CHECK (("orders"."status" = 'interrupted') = ("orders"."interrupted_reason" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "promo_code_products" (
	"code_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	CONSTRAINT "promo_code_products_code_id_product_id_pk" PRIMARY KEY("code_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "promo_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"type" "promo_type" NOT NULL,
	"value" integer NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"max_uses" integer,
	"one_use_per_phone" boolean DEFAULT true NOT NULL,
	"allow_on_preorder" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promo_codes_code_unique" UNIQUE("code"),
	CONSTRAINT "promo_codes_code_upper" CHECK ("promo_codes"."code" = upper("promo_codes"."code")),
	CONSTRAINT "promo_codes_value_valid" CHECK ("promo_codes"."value" > 0 AND ("promo_codes"."type" <> 'percent' OR "promo_codes"."value" <= 100)),
	CONSTRAINT "promo_codes_max_uses_pos" CHECK ("promo_codes"."max_uses" IS NULL OR "promo_codes"."max_uses" > 0),
	CONSTRAINT "promo_codes_dates" CHECK ("promo_codes"."starts_at" IS NULL OR "promo_codes"."ends_at" IS NULL OR "promo_codes"."ends_at" > "promo_codes"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "promo_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"discount_fcfa" integer NOT NULL,
	"limit_per_phone" boolean NOT NULL,
	"state" "redemption_state" DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"consumed_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	CONSTRAINT "promo_redemptions_discount_pos" CHECK ("promo_redemptions"."discount_fcfa" > 0)
);
--> statement-breakpoint
CREATE TABLE "cart_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cart_id" uuid NOT NULL,
	"product_size_id" uuid,
	"quota_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_items_one_source" CHECK (("cart_items"."product_size_id" IS NOT NULL)::int + ("cart_items"."quota_id" IS NOT NULL)::int = 1)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"promo_code_id" uuid,
	"promo_cart_item_id" uuid,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carts_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "ledger_kind" NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revenue_delta_fcfa" integer NOT NULL,
	"profit_delta_fcfa" integer NOT NULL,
	"order_id" uuid,
	"offplatform_sale_id" uuid,
	"note" text,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_single_source" CHECK (NOT ("ledger_entries"."order_id" IS NOT NULL AND "ledger_entries"."offplatform_sale_id" IS NOT NULL)),
	CONSTRAINT "ledger_entries_correction_has_note" CHECK ("ledger_entries"."kind" <> 'correction' OR length(trim(coalesce("ledger_entries"."note", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "offplatform_sale_fees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"label" text NOT NULL,
	"amount_fcfa" integer NOT NULL,
	CONSTRAINT "offplatform_sale_fees_amount_nonneg" CHECK ("offplatform_sale_fees"."amount_fcfa" >= 0)
);
--> statement-breakpoint
CREATE TABLE "offplatform_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" "sale_channel" NOT NULL,
	"product_id" uuid NOT NULL,
	"product_size_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"size_x10" smallint NOT NULL,
	"price_paid_fcfa" integer NOT NULL,
	"unit_cost_fcfa" integer NOT NULL,
	"customer_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offplatform_sales_amounts" CHECK ("offplatform_sales"."price_paid_fcfa" >= 0 AND "offplatform_sales"."unit_cost_fcfa" >= 0)
);
--> statement-breakpoint
CREATE TABLE "review_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"fit" "fit_indication" NOT NULL,
	CONSTRAINT "review_items_rating_range" CHECK ("review_items"."rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"order_rating" integer NOT NULL,
	"order_comment" text,
	"status" "review_status" NOT NULL,
	"hidden_reason" "hidden_reason",
	"filter_flags" text[] DEFAULT '{}'::text[] NOT NULL,
	"moderated_by" text,
	"moderated_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"editable_until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_rating_range" CHECK ("reviews"."order_rating" BETWEEN 1 AND 5),
	CONSTRAINT "reviews_hidden_has_reason" CHECK (("reviews"."status" = 'hidden') = ("reviews"."hidden_reason" IS NOT NULL)),
	CONSTRAINT "reviews_published_has_date" CHECK ("reviews"."status" NOT IN ('published','hidden') OR "reviews"."published_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"diff" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sizes" ADD CONSTRAINT "product_sizes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_duplicated_from_id_products_id_fk" FOREIGN KEY ("duplicated_from_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_size_id_product_sizes_id_fk" FOREIGN KEY ("product_size_id") REFERENCES "public"."product_sizes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_blocked_by_user_id_fk" FOREIGN KEY ("blocked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preorder_campaign_products" ADD CONSTRAINT "preorder_campaign_products_campaign_id_preorder_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."preorder_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preorder_campaign_products" ADD CONSTRAINT "preorder_campaign_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preorder_campaigns" ADD CONSTRAINT "preorder_campaigns_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preorder_quotas" ADD CONSTRAINT "preorder_quotas_campaign_product_id_preorder_campaign_products_id_fk" FOREIGN KEY ("campaign_product_id") REFERENCES "public"."preorder_campaign_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_lines" ADD CONSTRAINT "cost_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_lines" ADD CONSTRAINT "cost_lines_campaign_product_id_preorder_campaign_products_id_fk" FOREIGN KEY ("campaign_product_id") REFERENCES "public"."preorder_campaign_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_cancellations" ADD CONSTRAINT "order_cancellations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_cancellations" ADD CONSTRAINT "order_cancellations_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_exchanges" ADD CONSTRAINT "order_exchanges_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_exchanges" ADD CONSTRAINT "order_exchanges_old_item_id_order_items_id_fk" FOREIGN KEY ("old_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_exchanges" ADD CONSTRAINT "order_exchanges_new_item_id_order_items_id_fk" FOREIGN KEY ("new_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_exchanges" ADD CONSTRAINT "order_exchanges_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_size_id_product_sizes_id_fk" FOREIGN KEY ("product_size_id") REFERENCES "public"."product_sizes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_quota_id_preorder_quotas_id_fk" FOREIGN KEY ("quota_id") REFERENCES "public"."preorder_quotas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_released_by_user_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_replaces_item_id_order_items_id_fk" FOREIGN KEY ("replaces_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_contact_verified_by_user_id_fk" FOREIGN KEY ("contact_verified_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_by_user_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivered_by_user_id_fk" FOREIGN KEY ("delivered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_products" ADD CONSTRAINT "promo_code_products_code_id_promo_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "public"."promo_codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_products" ADD CONSTRAINT "promo_code_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_code_id_promo_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "public"."promo_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_product_size_id_product_sizes_id_fk" FOREIGN KEY ("product_size_id") REFERENCES "public"."product_sizes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_quota_id_preorder_quotas_id_fk" FOREIGN KEY ("quota_id") REFERENCES "public"."preorder_quotas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_promo_code_id_promo_codes_id_fk" FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_promo_cart_item_id_cart_items_id_fk" FOREIGN KEY ("promo_cart_item_id") REFERENCES "public"."cart_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_offplatform_sale_id_offplatform_sales_id_fk" FOREIGN KEY ("offplatform_sale_id") REFERENCES "public"."offplatform_sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offplatform_sale_fees" ADD CONSTRAINT "offplatform_sale_fees_sale_id_offplatform_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."offplatform_sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offplatform_sales" ADD CONSTRAINT "offplatform_sales_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offplatform_sales" ADD CONSTRAINT "offplatform_sales_product_size_id_product_sizes_id_fk" FOREIGN KEY ("product_size_id") REFERENCES "public"."product_sizes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offplatform_sales" ADD CONSTRAINT "offplatform_sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offplatform_sales" ADD CONSTRAINT "offplatform_sales_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_moderated_by_user_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "product_images_position_uq" ON "product_images" USING btree ("product_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "product_sizes_product_size_uq" ON "product_sizes" USING btree ("product_id","size_x10");--> statement-breakpoint
CREATE INDEX "products_visibility_idx" ON "products" USING btree ("is_hidden","archived_at");--> statement-breakpoint
CREATE INDEX "products_brand_idx" ON "products" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "products_category_idx" ON "products" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "products_price_idx" ON "products" USING btree ("sale_price_fcfa");--> statement-breakpoint
CREATE INDEX "products_name_trgm_idx" ON "products" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "stock_movements_size_idx" ON "stock_movements" USING btree ("product_size_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "preorder_campaign_products_uq" ON "preorder_campaign_products" USING btree ("campaign_id","product_id");--> statement-breakpoint
CREATE INDEX "preorder_campaign_products_product_idx" ON "preorder_campaign_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "preorder_campaigns_status_idx" ON "preorder_campaigns" USING btree ("status","ends_at");--> statement-breakpoint
CREATE UNIQUE INDEX "preorder_quotas_uq" ON "preorder_quotas" USING btree ("campaign_product_id","size_x10");--> statement-breakpoint
CREATE INDEX "cost_lines_product_idx" ON "cost_lines" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cost_lines_campaign_product_idx" ON "cost_lines" USING btree ("campaign_product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_cancellations_order_uq" ON "order_cancellations" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "order_exchanges_order_idx" ON "order_exchanges" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "order_items_size_active_idx" ON "order_items" USING btree ("product_size_id") WHERE "order_items"."state" IN ('reserved','sold');--> statement-breakpoint
CREATE INDEX "order_items_quota_active_idx" ON "order_items" USING btree ("quota_id") WHERE "order_items"."state" IN ('reserved','sold');--> statement-breakpoint
CREATE INDEX "orders_status_expires_idx" ON "orders" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "orders_customer_idx" ON "orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "orders_device_idx" ON "orders" USING btree ("device_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_created_idx" ON "orders" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "orders_handed_idx" ON "orders" USING btree ("handed_at") WHERE "orders"."status" = 'handed_to_courier';--> statement-breakpoint
CREATE UNIQUE INDEX "promo_redemptions_order_uq" ON "promo_redemptions" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_redemptions_one_per_phone_uq" ON "promo_redemptions" USING btree ("code_id","customer_id") WHERE "promo_redemptions"."limit_per_phone" AND "promo_redemptions"."state" <> 'released';--> statement-breakpoint
CREATE INDEX "promo_redemptions_code_state_idx" ON "promo_redemptions" USING btree ("code_id","state");--> statement-breakpoint
CREATE INDEX "cart_items_cart_idx" ON "cart_items" USING btree ("cart_id");--> statement-breakpoint
CREATE INDEX "carts_last_seen_idx" ON "carts" USING btree ("last_seen_at");--> statement-breakpoint
CREATE INDEX "ledger_entries_occurred_idx" ON "ledger_entries" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "ledger_entries_order_idx" ON "ledger_entries" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "offplatform_sale_fees_sale_idx" ON "offplatform_sale_fees" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "offplatform_sales_duplicate_idx" ON "offplatform_sales" USING btree ("customer_id","product_size_id","created_at");--> statement-breakpoint
CREATE INDEX "offplatform_sales_created_idx" ON "offplatform_sales" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "review_items_order_item_uq" ON "review_items" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "review_items_review_idx" ON "review_items" USING btree ("review_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_order_uq" ON "reviews" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "reviews_status_idx" ON "reviews" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id","created_at");