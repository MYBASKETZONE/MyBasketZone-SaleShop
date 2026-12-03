ALTER TABLE "settings" RENAME COLUMN "max_active_reservations_per_phone" TO "max_reserved_pairs_per_phone";--> statement-breakpoint
ALTER TABLE "settings" DROP CONSTRAINT "settings_limits_pos";--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_limits_pos" CHECK ("settings"."max_reserved_pairs_per_phone" > 0 AND "settings"."max_orders_per_device_24h" > 0 AND "settings"."suspect_after_expirations" > 0 AND "settings"."low_stock_threshold" >= 0);--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "max_reserved_pairs_per_phone" SET DEFAULT 3;--> statement-breakpoint
-- Règle clarifiée le 28 nov. : 3 PAIRES réservées au total par numéro (et non 2 réservations).
UPDATE "settings" SET "max_reserved_pairs_per_phone" = 3 WHERE "id" = 1 AND "max_reserved_pairs_per_phone" = 2;
