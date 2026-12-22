import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { auditLog, customers, ledgerEntries, offplatformSaleFees, offplatformSaleVoids, offplatformSales } from "@/db/schema";
import { formatSize } from "@/lib/rules/sizes";
import { correctionLedger, type CorrectionValues, offplatformLedger, type SaleChannel, type SaleValues, voidLedger } from "@/lib/rules/offplatform";
import type { StockDrop } from "@/lib/rules/stock-alerts";

import { watchStock } from "./stock-alerts";

type Client = Db | TxClient;

export type SellableProduct = {
  id: string;
  name: string;
  brand: string;
  salePriceFcfa: number;
  /** Prix de revient : à ne transmettre qu'à qui peut voir les bénéfices. */
  unitCostFcfa: number;
  sizes: { id: string; sizeX10: number; available: number }[];
};

/** Produits non archivés avec le disponible EN DIRECT de chaque pointure (stock − vendues − réservations valides). */
export async function listSellableProducts(client: Client): Promise<SellableProduct[]> {
  const r = await (client as Db).execute<{
    id: string; name: string; brand: string; sale: number; cost: number;
    size_id: string | null; size_x10: number | null; available: number | null;
  }>(sql`
    SELECT p.id, p.name, b.name AS brand, p.sale_price_fcfa AS sale,
           (p.purchase_price_fcfa + COALESCE((SELECT sum(cl.amount_fcfa) FROM cost_lines cl WHERE cl.product_id = p.id), 0))::int AS cost,
           ps.id AS size_id, ps.size_x10,
           (ps.stock - ps.sold - (
              SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
                AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
           ))::int AS available
    FROM products p JOIN brands b ON b.id = p.brand_id
    LEFT JOIN product_sizes ps ON ps.product_id = p.id
    WHERE p.archived_at IS NULL
    ORDER BY b.name, p.name, ps.size_x10`);
  const byProduct = new Map<string, SellableProduct>();
  for (const row of r.rows) {
    const product = byProduct.get(row.id) ?? { id: row.id, name: row.name, brand: row.brand, salePriceFcfa: row.sale, unitCostFcfa: row.cost, sizes: [] };
    if (row.size_id && row.size_x10 !== null) product.sizes.push({ id: row.size_id, sizeX10: row.size_x10, available: Math.max(0, row.available ?? 0) });
    byProduct.set(row.id, product);
  }
  return [...byProduct.values()];
}

export type SaleResult =
  | { ok: true; id: string; revenueFcfa: number; profitFcfa: number; availableAfter: number; stockAlerts: StockDrop[] }
  | { ok: false; reason: "unknown_size" | "out_of_stock" }
  | { ok: false; reason: "duplicate"; at: string; by: string };

/**
 * Vente conclue hors plateforme : une paire retirée du stock, une ligne au journal financier, l'auteur et la date gardés.
 * La pointure est verrouillée puis la disponibilité relue : deux saisies (ou une commande) ne vendent jamais la même
 * dernière paire (règle 2). Même numéro + même produit + même jour (heure du Bénin) = doublon probable, sauf `force`.
 */
export async function recordOffplatformSaleInTx(tx: TxClient, actorId: string, input: SaleValues & { force?: boolean }): Promise<SaleResult> {
  const found = await tx.execute<{ product_id: string; name: string; size_x10: number; stock: number; sold: number; reserved: number; cost: number }>(sql`
    SELECT ps.product_id, p.name, ps.size_x10, ps.stock, ps.sold,
           (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
               AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()) AS reserved,
           (p.purchase_price_fcfa + COALESCE((SELECT sum(cl.amount_fcfa) FROM cost_lines cl WHERE cl.product_id = p.id), 0))::int AS cost
    FROM product_sizes ps JOIN products p ON p.id = ps.product_id
    WHERE ps.id = ${input.productSizeId} AND p.archived_at IS NULL
    FOR UPDATE OF ps`);
  const size = found.rows[0];
  if (!size) return { ok: false, reason: "unknown_size" };
  // Le verrou est pris : le disponible lu ici ne bouge plus avant la fin de la transaction.
  const available = size.stock - size.sold - size.reserved;
  if (available < 1) return { ok: false, reason: "out_of_stock" };

  const [customer] = await tx
    .insert(customers)
    .values({ phoneE164: input.phoneE164 })
    .onConflictDoUpdate({ target: customers.phoneE164, set: { phoneE164: input.phoneE164 } })
    .returning({ id: customers.id });

  if (!input.force) {
    const dup = await tx.execute<{ created_at: Date | string; name: string }>(sql`
      SELECT os.created_at, u.name
      FROM offplatform_sales os JOIN "user" u ON u.id = os.created_by
      WHERE os.customer_id = ${customer.id} AND os.product_id = ${size.product_id}
        AND (os.created_at AT TIME ZONE 'Africa/Porto-Novo')::date = (clock_timestamp() AT TIME ZONE 'Africa/Porto-Novo')::date
        AND NOT EXISTS (SELECT 1 FROM offplatform_sale_voids v WHERE v.sale_id = os.id)
      ORDER BY os.created_at DESC LIMIT 1`);
    if (dup.rows[0]) return { ok: false, reason: "duplicate", at: new Date(dup.rows[0].created_at).toISOString(), by: dup.rows[0].name };
  }

  const drops = await watchStock(tx, [input.productSizeId]);
  const feesFcfa = input.fees.reduce((n, f) => n + f.amountFcfa, 0);
  const [sale] = await tx
    .insert(offplatformSales)
    .values({
      channel: input.channel,
      productId: size.product_id,
      productSizeId: input.productSizeId,
      productName: size.name,
      sizeX10: size.size_x10,
      pricePaidFcfa: input.pricePaidFcfa,
      unitCostFcfa: size.cost,
      customerId: customer.id,
      createdBy: actorId,
    })
    .returning({ id: offplatformSales.id });
  if (input.fees.length > 0) {
    await tx.insert(offplatformSaleFees).values(input.fees.map((f) => ({ saleId: sale.id, label: f.label, amountFcfa: f.amountFcfa })));
  }
  await tx.execute(sql`UPDATE product_sizes SET sold = sold + 1, updated_at = now() WHERE id = ${input.productSizeId}`);
  await tx.execute(sql`UPDATE products SET sold_count = sold_count + 1 WHERE id = ${size.product_id}`);

  const ledger = offplatformLedger({ pricePaidFcfa: input.pricePaidFcfa, unitCostFcfa: size.cost, feesFcfa });
  await tx.insert(ledgerEntries).values({
    kind: "offplatform_sale",
    occurredAt: sql`clock_timestamp()`,
    ...ledger,
    offplatformSaleId: sale.id,
    actorId,
  });
  await tx.insert(auditLog).values({
    actorId,
    action: "offplatform_sale.create",
    entityType: "offplatform_sale",
    entityId: sale.id,
    diff: { channel: input.channel, productId: size.product_id, sizeX10: size.size_x10, pricePaidFcfa: input.pricePaidFcfa, feesFcfa, forced: input.force === true },
  });
  return { ok: true, id: sale.id, revenueFcfa: ledger.revenueDeltaFcfa, profitFcfa: ledger.profitDeltaFcfa, availableAfter: available - 1, stockAlerts: await drops() };
}

/** Correction financière : une ligne signée au journal, sans effet sur le stock. On ne supprime rien : on compense. */
export async function recordCorrectionInTx(tx: TxClient, actorId: string, input: CorrectionValues): Promise<{ id: string; revenueFcfa: number; profitFcfa: number }> {
  const ledger = correctionLedger({ sign: input.sign, amountFcfa: input.amountFcfa, scope: input.scope });
  const [entry] = await tx
    .insert(ledgerEntries)
    .values({ kind: "correction", occurredAt: sql`clock_timestamp()`, ...ledger, note: input.note, actorId })
    .returning({ id: ledgerEntries.id });
  await tx.insert(auditLog).values({
    actorId,
    action: "ledger.correction.create",
    entityType: "ledger_entry",
    entityId: entry.id,
    diff: { ...ledger, scope: input.scope, note: input.note },
  });
  return { id: entry.id, revenueFcfa: ledger.revenueDeltaFcfa, profitFcfa: ledger.profitDeltaFcfa };
}

export type VoidResult =
  | { ok: true; revenueFcfa: number; profitFcfa: number; availableAfter: number }
  | { ok: false; reason: "not_found" | "already_voided" };

/**
 * Annulation d'une vente hors plateforme (saisie par erreur : mauvaise pointure, mauvais produit…).
 * Rien n'est supprimé ni modifié : une ligne d'annulation est ajoutée, la paire retourne en stock et une écriture
 * inverse (exactement l'opposé du CA et du bénéfice d'origine) est ajoutée au journal financier. La pointure est
 * verrouillée comme pour une vente, et l'unicité de l'annulation interdit de la rejouer.
 */
export async function voidOffplatformSaleInTx(tx: TxClient, actorId: string, input: { saleId: string; note: string }): Promise<VoidResult> {
  const found = await tx.execute<{ product_id: string; product_size_id: string; size_x10: number; stock: number; sold: number; reserved: number; revenue: number; profit: number }>(sql`
    SELECT os.product_id, os.product_size_id, os.size_x10, ps.stock, ps.sold,
           (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
               AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()) AS reserved,
           le.revenue_delta_fcfa AS revenue, le.profit_delta_fcfa AS profit
    FROM offplatform_sales os
    JOIN product_sizes ps ON ps.id = os.product_size_id
    JOIN ledger_entries le ON le.offplatform_sale_id = os.id AND le.kind = 'offplatform_sale'
    WHERE os.id = ${input.saleId}
    FOR UPDATE OF ps`);
  const row = found.rows[0];
  if (!row) return { ok: false, reason: "not_found" };
  // Le verrou de la pointure sérialise les annulations ; l'index unique est le filet de sécurité.
  const already = await tx.execute(sql`SELECT 1 FROM offplatform_sale_voids WHERE sale_id = ${input.saleId}`);
  if (already.rows.length > 0) return { ok: false, reason: "already_voided" };

  await tx.insert(offplatformSaleVoids).values({ saleId: input.saleId, note: input.note, voidedBy: actorId });
  await tx.execute(sql`UPDATE product_sizes SET sold = sold - 1, updated_at = now() WHERE id = ${row.product_size_id} AND sold > 0`);
  await tx.execute(sql`UPDATE products SET sold_count = sold_count - 1 WHERE id = ${row.product_id} AND sold_count > 0`);
  const inverse = voidLedger({ revenueDeltaFcfa: row.revenue, profitDeltaFcfa: row.profit });
  await tx.insert(ledgerEntries).values({
    kind: "offplatform_void",
    occurredAt: sql`clock_timestamp()`,
    ...inverse,
    offplatformSaleId: input.saleId,
    note: input.note,
    actorId,
  });
  await tx.insert(auditLog).values({
    actorId,
    action: "offplatform_sale.void",
    entityType: "offplatform_sale",
    entityId: input.saleId,
    diff: { ...inverse, note: input.note, sizeX10: row.size_x10 },
  });
  return { ok: true, revenueFcfa: inverse.revenueDeltaFcfa, profitFcfa: inverse.profitDeltaFcfa, availableAfter: row.stock - row.sold + 1 - row.reserved };
}

export type JournalRow = {
  id: string;
  /** Identifiant de la vente concernée (vente ou annulation), null pour une correction. */
  saleId: string | null;
  /** Vente déjà annulée : plus d'action possible. */
  voided: boolean;
  /** « void » : écriture inverse d'une vente annulée. */
  kind: "sale" | "correction" | "void";
  at: string;
  channel: SaleChannel | null;
  /** Vente ou annulation : « Nike Dunk Low Panda · EU 41 » ; correction : le motif. */
  detail: string;
  /** Annulation : le motif. */
  note: string | null;
  phoneE164: string | null;
  feesFcfa: number;
  /** Correction : portée de la correction. */
  scope: "both" | "profit" | null;
  who: string;
  /** Vente : montant encaissé ; correction : montant signé. */
  amountFcfa: number;
};

/** `corrections` compte aussi les annulations (même filtre dans l'écran). */
export type Journal = { rows: JournalRow[]; sales: number; corrections: number };

/** Journal des saisies (ventes hors plateforme et corrections), les plus récentes d'abord. */
export async function listJournal(client: Client, limit = 50): Promise<Journal> {
  const r = await (client as Db).execute<{
    id: string; sale_id: string | null; voided: boolean; kind: string; occurred_at: Date | string; revenue: number; profit: number; note: string | null; who: string;
    channel: SaleChannel | null; product_name: string | null; size_x10: number | null; phone: string | null; fees: number | null;
  }>(sql`
    SELECT le.id, le.offplatform_sale_id AS sale_id,
           EXISTS (SELECT 1 FROM offplatform_sale_voids v WHERE v.sale_id = le.offplatform_sale_id) AS voided,
           le.kind, le.occurred_at, le.revenue_delta_fcfa AS revenue, le.profit_delta_fcfa AS profit, le.note, u.name AS who,
           os.channel, os.product_name, os.size_x10, c.phone_e164 AS phone,
           (SELECT COALESCE(sum(f.amount_fcfa), 0)::int FROM offplatform_sale_fees f WHERE f.sale_id = os.id) AS fees
    FROM ledger_entries le
    JOIN "user" u ON u.id = le.actor_id
    LEFT JOIN offplatform_sales os ON os.id = le.offplatform_sale_id
    LEFT JOIN customers c ON c.id = os.customer_id
    WHERE le.kind IN ('offplatform_sale', 'offplatform_void', 'correction')
    ORDER BY le.occurred_at DESC, le.created_at DESC
    LIMIT ${limit}`);
  const counts = await (client as Db).execute<{ kind: string; n: number }>(sql`
    SELECT kind, count(*)::int AS n FROM ledger_entries WHERE kind IN ('offplatform_sale', 'offplatform_void', 'correction') GROUP BY kind`);
  const count = (k: string) => counts.rows.find((c) => c.kind === k)?.n ?? 0;
  return {
    sales: count("offplatform_sale"),
    corrections: count("correction") + count("offplatform_void"),
    rows: r.rows.map((x) => {
      const kind = x.kind === "offplatform_sale" ? "sale" : x.kind === "offplatform_void" ? "void" : "correction";
      const sold = kind !== "correction";
      return {
        id: x.id,
        saleId: x.sale_id,
        voided: kind === "sale" && x.voided,
        kind,
        at: new Date(x.occurred_at).toISOString(),
        channel: x.channel,
        detail: sold ? `${x.product_name} · EU ${formatSize(x.size_x10 ?? 0)}` : (x.note ?? ""),
        note: kind === "void" ? x.note : null,
        phoneE164: x.phone,
        feesFcfa: x.fees ?? 0,
        scope: kind === "correction" ? (x.revenue === 0 ? "profit" : "both") : null,
        who: x.who,
        amountFcfa: kind === "correction" ? x.profit : x.revenue,
      };
    }),
  };
}
