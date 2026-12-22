import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { describeEvent, type EventTone } from "@/lib/rules/order-events";
import { formatFcfa } from "@/lib/rules/money";
import { formatSize } from "@/lib/rules/sizes";
import { type LedgerRow, orderBucket, type OrderBuckets } from "@/lib/rules/stats";

type Client = Db | TxClient;
const q = (c: Client) => c as Db;

/** Écritures du journal financier entre deux instants (début inclus, fin exclue). Source unique des chiffres d'argent. */
export async function listLedgerRows(client: Client, from: Date, to: Date): Promise<LedgerRow[]> {
  const r = await q(client).execute<{ at: Date | string; kind: string; revenue: number; profit: number; ref: string | null }>(sql`
    SELECT le.occurred_at AS at, le.kind, le.revenue_delta_fcfa AS revenue, le.profit_delta_fcfa AS profit, o.reference AS ref
    FROM ledger_entries le LEFT JOIN orders o ON o.id = le.order_id
    WHERE le.occurred_at >= ${from.toISOString()}::timestamptz AND le.occurred_at < ${to.toISOString()}::timestamptz
    ORDER BY le.occurred_at`);
  return r.rows.map((x) => ({ at: new Date(x.at), kind: x.kind, revenueFcfa: x.revenue, profitFcfa: x.profit, ref: x.ref }));
}

/**
 * Paires vendues : paires de commandes payées dans la période (encore vendues : une annulation les retire) plus les
 * ventes hors plateforme non annulées. `offplatform` est la part saisie hors plateforme.
 */
export async function countPairs(client: Client, from: Date, to: Date): Promise<{ pairs: number; offplatform: number }> {
  const r = await q(client).execute<{ online: number; off: number }>(sql`
    SELECT
      (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.state = 'sold' AND o.paid_at >= ${from.toISOString()}::timestamptz AND o.paid_at < ${to.toISOString()}::timestamptz) AS online,
      (SELECT count(*)::int FROM offplatform_sales os
        WHERE os.created_at >= ${from.toISOString()}::timestamptz AND os.created_at < ${to.toISOString()}::timestamptz
          AND NOT EXISTS (SELECT 1 FROM offplatform_sale_voids v WHERE v.sale_id = os.id)) AS off`);
  const row = r.rows[0] ?? { online: 0, off: 0 };
  return { pairs: row.online + row.off, offplatform: row.off };
}

/** Commandes CRÉÉES dans la période, réparties par statut (une réservation échue compte comme interrompue). */
export async function countOrdersByBucket(client: Client, from: Date, to: Date): Promise<OrderBuckets & { total: number }> {
  const r = await q(client).execute<{ status: string; expired: boolean; n: number }>(sql`
    SELECT status, (status = 'pending_payment' AND expires_at <= clock_timestamp()) AS expired, count(*)::int AS n
    FROM orders
    WHERE created_at >= ${from.toISOString()}::timestamptz AND created_at < ${to.toISOString()}::timestamptz
    GROUP BY status, expired`);
  const out = { finalized: 0, inProgress: 0, interrupted: 0, cancelled: 0, total: 0 };
  for (const row of r.rows) {
    out[orderBucket(row.status, row.expired)] += row.n;
    out.total += row.n;
  }
  return out;
}

export type QueueOrder = {
  id: string;
  reference: string;
  customerName: string;
  /** « Jordan 1 Low · EU 44 · 85 000 FCFA » ou « 2 paires · 126 200 FCFA ». */
  meta: string;
  expiresAt: string;
  verified: boolean;
  isPreorder: boolean;
};

export type LateHandover = { id: string; reference: string; customerName: string; firstName: string; phoneE164: string | null; meta: string; days: number };
export type LowStockSize = { sizeId: string; productName: string; sizeX10: number; available: number };
export type FeedItem = { id: string; text: string; meta: string; tone: EventTone; at: string };

export type OperationsData = {
  pending: QueueOrder[];
  pendingCount: number;
  lateHandovers: LateHandover[];
  lowStock: LowStockSize[];
  blockedNumbers: number;
  paidToShip: number;
};

const LATE_DAYS = 3;

/** Ce qu'il y a à traiter maintenant (CdC §5.1) : réservations en cours, remises au livreur en retard, stock bas, numéros bloqués. */
export async function getOperations(client: Client): Promise<OperationsData> {
  const [pending, late, low, blocked, paid] = await Promise.all([
    q(client).execute<{
      id: string; reference: string; first_name: string; last_name: string; total: number; expires_at: Date | string;
      verified: boolean; pre: boolean; pairs: number; first_name_item: string | null; first_size: number | null;
    }>(sql`
      SELECT o.id, o.reference, o.first_name, o.last_name, o.total_fcfa AS total, o.expires_at,
             (o.contact_verified_at IS NOT NULL) AS verified,
             EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.quota_id IS NOT NULL) AS pre,
             (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.state = 'reserved') AS pairs,
             (SELECT oi.product_name FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at LIMIT 1) AS first_name_item,
             (SELECT oi.size_x10 FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at LIMIT 1) AS first_size
      FROM orders o
      WHERE o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
      ORDER BY o.expires_at
      LIMIT 50`),
    q(client).execute<{
      id: string; reference: string; first_name: string; last_name: string; total: number; days: number; name: string | null; size: number | null; pairs: number; phone: string | null;
    }>(sql`
      SELECT o.id, o.reference, o.first_name, o.last_name, o.total_fcfa AS total,
             (SELECT c.phone_e164 FROM customers c WHERE c.id = o.customer_id) AS phone,
             floor(extract(epoch FROM (clock_timestamp() - o.handed_at)) / 86400)::int AS days,
             (SELECT oi.product_name FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at LIMIT 1) AS name,
             (SELECT oi.size_x10 FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at LIMIT 1) AS size,
             (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.state <> 'exchanged') AS pairs
      FROM orders o
      WHERE o.status = 'handed_to_courier' AND o.handed_at < clock_timestamp() - make_interval(days => ${LATE_DAYS})
      ORDER BY o.handed_at
      LIMIT 20`),
    q(client).execute<{ id: string; name: string; size_x10: number; available: number }>(sql`
      SELECT ps.id, p.name, ps.size_x10,
             (ps.stock - ps.sold - (
                SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
                WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
                  AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
             ))::int AS available
      FROM product_sizes ps JOIN products p ON p.id = ps.product_id
      WHERE ps.offered AND ps.stock > 0 AND NOT p.is_hidden AND p.archived_at IS NULL
        AND (ps.stock - ps.sold - (
                SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
                WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
                  AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
             )) <= (SELECT low_stock_threshold FROM settings LIMIT 1)
      ORDER BY available, p.name, ps.size_x10
      LIMIT 80`),
    q(client).execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM customers WHERE blocked_at IS NOT NULL`),
    q(client).execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM orders WHERE status = 'paid'`),
  ]);

  const meta = (name: string | null, size: number | null, pairs: number, total: number) =>
    pairs > 1 ? `${pairs} paires · ${formatFcfa(total)}` : `${name ?? "Paire"} · EU ${formatSize(size ?? 0)} · ${formatFcfa(total)}`;

  return {
    pending: pending.rows.slice(0, 6).map((o) => ({
      id: o.id,
      reference: o.reference,
      customerName: `${o.first_name} ${o.last_name}`,
      meta: `${o.pre ? "Précommande · " : ""}${meta(o.first_name_item, o.first_size, o.pairs, o.total)}`,
      expiresAt: new Date(o.expires_at).toISOString(),
      verified: o.verified,
      isPreorder: o.pre,
    })),
    pendingCount: pending.rows.length,
    lateHandovers: late.rows.map((o) => ({
      id: o.id,
      reference: o.reference,
      customerName: `${o.first_name} ${o.last_name}`,
      firstName: o.first_name,
      phoneE164: o.phone,
      meta: meta(o.name, o.size, o.pairs, o.total),
      days: o.days,
    })),
    lowStock: low.rows.map((s) => ({ sizeId: s.id, productName: s.name, sizeX10: s.size_x10, available: Math.max(0, s.available) })),
    blockedNumbers: blocked.rows[0]?.n ?? 0,
    paidToShip: paid.rows[0]?.n ?? 0,
  };
}

/** Dernières actions sur les commandes (historique des commandes, decisions.md §4), les plus récentes d'abord. */
export async function getActivityFeed(client: Client, limit = 6): Promise<FeedItem[]> {
  const r = await q(client).execute<{
    id: string; type: string; data: Record<string, unknown> | null; at: Date | string; actor: string | null;
    reference: string; first_name: string; last_name: string;
  }>(sql`
    SELECT e.id, e.type, e.data, e.created_at AS at, u.name AS actor, o.reference, o.first_name, o.last_name
    FROM order_events e
    JOIN orders o ON o.id = e.order_id
    LEFT JOIN "user" u ON u.id = e.actor_id
    ORDER BY e.created_at DESC
    LIMIT ${limit}`);
  return r.rows.map((e) => {
    const d = describeEvent({ type: e.type, actorName: e.actor, data: e.data }, `${e.first_name} ${e.last_name}`);
    return { id: e.id, text: `${d.text} · ${e.reference}`, meta: d.who, tone: d.tone, at: new Date(e.at).toISOString() };
  });
}

/** Paires vendues par jour béninois (clé « AAAA-MM-JJ »), mêmes règles que `countPairs`. */
export async function listPairDays(client: Client, from: Date, to: Date): Promise<{ day: string; pairs: number }[]> {
  const r = await q(client).execute<{ day: string; n: number }>(sql`
    SELECT day, sum(n)::int AS n FROM (
      SELECT to_char(o.paid_at AT TIME ZONE 'Africa/Porto-Novo', 'YYYY-MM-DD') AS day, count(*)::int AS n
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.state = 'sold' AND o.paid_at >= ${from.toISOString()}::timestamptz AND o.paid_at < ${to.toISOString()}::timestamptz
      GROUP BY 1
      UNION ALL
      SELECT to_char(os.created_at AT TIME ZONE 'Africa/Porto-Novo', 'YYYY-MM-DD'), count(*)::int
      FROM offplatform_sales os
      WHERE os.created_at >= ${from.toISOString()}::timestamptz AND os.created_at < ${to.toISOString()}::timestamptz
        AND NOT EXISTS (SELECT 1 FROM offplatform_sale_voids v WHERE v.sale_id = os.id)
      GROUP BY 1
    ) t GROUP BY day ORDER BY day`);
  return r.rows.map((x) => ({ day: x.day, pairs: x.n }));
}

/** Date de la première écriture financière (borne de la navigation des rapports) ; null si le journal est vide. */
export async function firstLedgerAt(client: Client): Promise<Date | null> {
  const r = await q(client).execute<{ at: Date | string | null }>(sql`SELECT min(occurred_at) AS at FROM ledger_entries`);
  return r.rows[0]?.at ? new Date(r.rows[0].at) : null;
}
