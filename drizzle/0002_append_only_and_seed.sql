-- Ligne unique des paramètres (valeurs par défaut du schéma).
INSERT INTO "settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint

-- Tables d'audit et journal financier : jamais modifiées ni supprimées.
-- On compense par une écriture inverse (CLAUDE.md, règle 8).
CREATE OR REPLACE FUNCTION forbid_update_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'La table % est en ajout seul : % interdit', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER stock_movements_append_only
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER order_events_append_only
  BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER offplatform_sales_append_only
  BEFORE UPDATE OR DELETE ON "offplatform_sales"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER offplatform_sale_fees_append_only
  BEFORE UPDATE OR DELETE ON "offplatform_sale_fees"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
