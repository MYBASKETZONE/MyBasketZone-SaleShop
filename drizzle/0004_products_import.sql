CREATE TABLE "import_runs" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"actor_id" text NOT NULL,
	"file_name" text NOT NULL,
	"products_count" integer NOT NULL,
	"pairs_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_runs_singleton" CHECK ("import_runs"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "is_hidden" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "product_images" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "product_sizes" ADD COLUMN "offered" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "import_runs" ADD CONSTRAINT "import_runs_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Marques et catégories de départ (catégories fixées par Wesley le 29 nov.).
INSERT INTO "brands" ("name") VALUES ('Nike'),('Adidas'),('New Balance'),('Jordan'),('Converse'),('Puma'),('Asics') ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "categories" ("name") VALUES ('Streetwear'),('Casual'),('Classic') ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Le journal d'import ne se modifie ni ne se supprime : le verrou de l'import unique reste définitif.
CREATE TRIGGER "import_runs_append_only" BEFORE UPDATE OR DELETE ON "import_runs" FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
