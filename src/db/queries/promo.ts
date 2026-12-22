import { eq, sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { auditLog, promoCodeProducts, promoCodes } from "@/db/schema";
import { evaluatePromo, normalizeCode, PROMO_MESSAGES, type PromoCode, type PromoLine, promoStatus, type PromoStatus, type PromoValues } from "@/lib/rules/promo";

type Client = Db | TxClient;

/**
 * Utilisations d'un code : consommées (commande payée) + réservées par une commande ENCORE valide. Comme pour le
 * stock, une réservation expirée cesse de compter dès son heure, sans attendre le cron.
 */
const USES_SQL = sql`(
  SELECT count(*)::int FROM promo_redemptions r JOIN orders o ON o.id = r.order_id
  WHERE r.code_id = p.id AND (r.state = 'consumed'
    OR (r.state = 'reserved' AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp())))`;

type Row = {
  id: string; code: string; type: "fixed" | "percent"; value: number; starts_at: string | null; ends_at: string | null;
  max_uses: number | null; one_use_per_phone: boolean; allow_on_preorder: boolean; is_active: boolean; uses: number; product_ids: string[] | null;
};

async function readCodes(client: Client, where: ReturnType<typeof sql>): Promise<PromoCode[]> {
  const r = await (client as Db).execute<Row>(sql`
    SELECT p.id, p.code, p.type, p.value, p.starts_at, p.ends_at, p.max_uses, p.one_use_per_phone, p.allow_on_preorder, p.is_active,
           ${USES_SQL} AS uses,
           (SELECT array_agg(cp.product_id::text) FROM promo_code_products cp WHERE cp.code_id = p.id) AS product_ids
    FROM promo_codes p WHERE ${where} ORDER BY p.created_at DESC`);
  return r.rows.map((x) => ({
    id: x.id, code: x.code, type: x.type, value: x.value,
    startsAt: x.starts_at ? new Date(x.starts_at) : null,
    endsAt: x.ends_at ? new Date(x.ends_at) : null,
    maxUses: x.max_uses, uses: x.uses, isActive: x.is_active, oneUsePerPhone: x.one_use_per_phone,
    allowOnPreorder: x.allow_on_preorder, productIds: x.product_ids ?? [],
  }));
}

export async function findPromoByCode(client: Client, text: string): Promise<PromoCode | null> {
  const code = normalizeCode(text);
  if (!code) return null;
  return (await readCodes(client, sql`p.code = ${code}`))[0] ?? null;
}

export async function findPromoById(client: Client, id: string): Promise<PromoCode | null> {
  return (await readCodes(client, sql`p.id = ${id}`))[0] ?? null;
}

export type PromoOutcome =
  | { ok: true; codeId: string; code: string; targetKey: string; discountFcfa: number; limitPerPhone: boolean }
  | { ok: false; message: string };

/**
 * Vérification AU MOMENT DE LA COMMANDE (CdC §6.3), dans la transaction de réservation : le code est verrouillé
 * (deux commandes simultanées ne dépassent pas son plafond), puis existence, dates, utilisations, produit éligible,
 * et « une utilisation par numéro » si elle est activée.
 */
export async function checkPromoInTx(
  tx: TxClient,
  input: { code: string; customerId: string; lines: PromoLine[]; wantedKey: string | null; now: Date },
): Promise<PromoOutcome> {
  const normalized = normalizeCode(input.code);
  const locked = await tx.execute<{ id: string }>(sql`SELECT id FROM promo_codes WHERE code = ${normalized} FOR UPDATE`);
  const promo = locked.rows[0] ? await findPromoById(tx, locked.rows[0].id) : null;
  const evaluation = evaluatePromo(promo, input.lines, input.now, input.wantedKey);
  if (!evaluation.ok) return { ok: false, message: PROMO_MESSAGES[evaluation.reason] };
  if (promo!.oneUsePerPhone) {
    const used = await tx.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM promo_redemptions WHERE code_id = ${promo!.id} AND customer_id = ${input.customerId} AND state <> 'released'`);
    if (used.rows[0].n > 0) return { ok: false, message: PROMO_MESSAGES.already_used };
  }
  return { ok: true, codeId: promo!.id, code: promo!.code, targetKey: evaluation.targetKey, discountFcfa: evaluation.discountFcfa, limitPerPhone: promo!.oneUsePerPhone };
}

export type PromoSummary = PromoCode & { status: PromoStatus; grantedFcfa: number; productNames: string[]; createdAt: string };

/**
 * Remises réellement accordées : commandes payées et NON annulées. Après une annulation l'utilisation reste consommée
 * (plafond, une fois par numéro), mais la remise ne correspond plus à une vente (Wesley, 9 déc.).
 */
const GRANTED_SQL = sql`(
  SELECT coalesce(sum(r.discount_fcfa), 0)::int FROM promo_redemptions r JOIN orders o ON o.id = r.order_id
  WHERE r.code_id = p.id AND r.state = 'consumed' AND o.status <> 'cancelled')`;

export type PromoMonthStats = { uses: number; reserved: number; grantedFcfa: number };

/**
 * Chiffres du mois en cours (jours du Bénin) : utilisations par date de commande (payées + réservées encore valides),
 * remises par date de paiement, hors commandes annulées.
 */
export async function getPromoMonthStats(client: Client, now: Date): Promise<PromoMonthStats> {
  const r = await (client as Db).execute<{ consumed: number; reserved: number; granted: number }>(sql`
    WITH m AS (SELECT date_trunc('month', ${now.toISOString()}::timestamptz AT TIME ZONE 'Africa/Porto-Novo') AT TIME ZONE 'Africa/Porto-Novo' AS start)
    SELECT count(*) FILTER (WHERE r.state = 'consumed' AND r.created_at >= m.start)::int AS consumed,
           count(*) FILTER (WHERE r.state = 'reserved' AND r.created_at >= m.start AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp())::int AS reserved,
           coalesce(sum(r.discount_fcfa) FILTER (WHERE r.state = 'consumed' AND o.status <> 'cancelled' AND r.consumed_at >= m.start), 0)::int AS granted
    FROM promo_redemptions r JOIN orders o ON o.id = r.order_id CROSS JOIN m`);
  const x = r.rows[0];
  return { uses: x.consumed + x.reserved, reserved: x.reserved, grantedFcfa: x.granted };
}

export async function listPromoCodes(client: Client, now: Date): Promise<PromoSummary[]> {
  const codes = await readCodes(client, sql`true`);
  const extra = await (client as Db).execute<{ id: string; granted: number; names: string[] | null; created_at: string }>(sql`
    SELECT p.id, ${GRANTED_SQL} AS granted, p.created_at,
           (SELECT array_agg(pr.name ORDER BY pr.name) FROM promo_code_products cp JOIN products pr ON pr.id = cp.product_id WHERE cp.code_id = p.id) AS names
    FROM promo_codes p`);
  const byId = new Map(extra.rows.map((e) => [e.id, e]));
  return codes.map((c) => ({ ...c, status: promoStatus(c, now), grantedFcfa: byId.get(c.id)?.granted ?? 0, productNames: byId.get(c.id)?.names ?? [], createdAt: new Date(byId.get(c.id)!.created_at).toISOString() }));
}

export type PromoUse = {
  orderId: string; reference: string; customer: string; pair: string; sizeX10: number; discountFcfa: number;
  state: "reserved" | "consumed" | "released";
  /** Commande annulée après paiement : utilisation consommée, remise hors total. */
  cancelled: boolean;
};

/** Commandes concernées par un code, les plus récentes d'abord. */
export async function listPromoUses(client: Client, codeId: string): Promise<PromoUse[]> {
  const r = await (client as Db).execute<{ order_id: string; reference: string; first_name: string; last_name: string; name: string; size_x10: number; discount: number; state: PromoUse["state"]; cancelled: boolean }>(sql`
    SELECT o.id AS order_id, o.reference, o.first_name, o.last_name, oi.product_name AS name, oi.size_x10, r.discount_fcfa AS discount,
           -- Une réservation expirée est rendue dès son heure, même si « Interrompue » n'est pas encore enregistré (règle 4).
           CASE WHEN r.state = 'reserved' AND NOT (o.status = 'pending_payment' AND o.expires_at > clock_timestamp())
                THEN 'released' ELSE r.state::text END AS state,
           (o.status = 'cancelled') AS cancelled
    FROM promo_redemptions r JOIN orders o ON o.id = r.order_id JOIN order_items oi ON oi.id = r.order_item_id
    WHERE r.code_id = ${codeId} ORDER BY r.created_at DESC LIMIT 200`);
  return r.rows.map((x) => ({ orderId: x.order_id, reference: x.reference, customer: `${x.first_name} ${x.last_name.charAt(0).toUpperCase()}.`, pair: x.name, sizeX10: x.size_x10, discountFcfa: x.discount, state: x.state, cancelled: x.cancelled }));
}

export async function createPromoCode(tx: TxClient, actorId: string, v: PromoValues): Promise<{ ok: true; id: string } | { ok: false; reason: "taken" }> {
  const [row] = await tx
    .insert(promoCodes)
    .values({ code: v.code, type: v.type, value: v.value, startsAt: v.startsAt, endsAt: v.endsAt, maxUses: v.maxUses, oneUsePerPhone: v.oneUsePerPhone, allowOnPreorder: v.allowOnPreorder, createdBy: actorId })
    .onConflictDoNothing()
    .returning({ id: promoCodes.id });
  if (!row) return { ok: false, reason: "taken" };
  if (v.productIds.length > 0) await tx.insert(promoCodeProducts).values(v.productIds.map((productId) => ({ codeId: row.id, productId })));
  await tx.insert(auditLog).values({ actorId, action: "promo.create", entityType: "promo_code", entityId: row.id, diff: { code: v.code, type: v.type, value: v.value, maxUses: v.maxUses } });
  return { ok: true, id: row.id };
}

/** Désactive un code. Les commandes déjà réservées le gardent (maquette). On ne supprime jamais un code utilisé. */
export async function stopPromoCode(tx: TxClient, actorId: string, id: string): Promise<boolean> {
  const rows = await tx.update(promoCodes).set({ isActive: false }).where(eq(promoCodes.id, id)).returning({ code: promoCodes.code });
  if (rows.length === 0) return false;
  await tx.insert(auditLog).values({ actorId, action: "promo.stop", entityType: "promo_code", entityId: id, diff: { code: rows[0].code } });
  return true;
}
