import { pgEnum } from "drizzle-orm/pg-core";

export const staffRoles = ["admin", "flow", "accounting"] as const;
export type StaffRole = (typeof staffRoles)[number];

export const orderStatus = pgEnum("order_status", [
  "pending_payment",
  "paid",
  "ordered_from_supplier",
  "arrived",
  "handed_to_courier",
  "delivered",
  "interrupted",
  "cancelled",
]);

export const interruptedReason = pgEnum("interrupted_reason", [
  "expired",
  "manual",
  "abandoned",
]);

export const orderItemState = pgEnum("order_item_state", [
  "reserved",
  "sold",
  "released",
  "cancelled_returned",
  "cancelled_kept",
  "exchanged",
]);

export const cancellationReason = pgEnum("cancellation_reason", [
  "customer",
  "exchange_impossible",
  "other",
]);

export const promoType = pgEnum("promo_type", ["fixed", "percent"]);

export const redemptionState = pgEnum("redemption_state", [
  "reserved",
  "consumed",
  "released",
]);

export const campaignStatus = pgEnum("campaign_status", [
  "draft",
  "active",
  "closed",
]);

export const saleChannel = pgEnum("sale_channel", [
  "whatsapp",
  "instagram",
  "shop",
]);

export const ledgerKind = pgEnum("ledger_kind", [
  "sale",
  "offplatform_sale",
  "offplatform_void",
  "refund",
  "exchange_adjustment",
  "correction",
]);

export const stockMovementReason = pgEnum("stock_movement_reason", [
  "initial",
  "import",
  "adjustment",
  "arrival",
  "correction",
]);

export const reviewStatus = pgEnum("review_status", [
  "published",
  "pending",
  "rejected",
  "hidden",
]);

export const hiddenReason = pgEnum("hidden_reason", [
  "insult",
  "off_topic",
  "personal_data",
]);

export const fitIndication = pgEnum("fit_indication", [
  "small",
  "normal",
  "large",
]);
