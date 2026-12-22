import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { auditLog } from "@/db/schema";

type Client = Db | TxClient;
const q = (c: Client) => c as Db;

export const MAX_REASON_LENGTH = 200;

export type BlockedNumber = { id: string; phoneE164: string; reason: string | null; at: Date; by: string | null };
export type SuspectNumber = { id: string; phoneE164: string; expired: number };

/** Numéros bloqués (ils ne peuvent plus réserver), les plus récents d'abord. */
export async function listBlockedNumbers(client: Client): Promise<BlockedNumber[]> {
  const r = await q(client).execute<{ id: string; phone: string; reason: string | null; at: Date | string; by: string | null }>(sql`
    SELECT c.id, c.phone_e164 AS phone, c.blocked_reason AS reason, c.blocked_at AS at, u.name AS by
    FROM customers c LEFT JOIN "user" u ON u.id = c.blocked_by
    WHERE c.blocked_at IS NOT NULL
    ORDER BY c.blocked_at DESC`);
  return r.rows.map((x) => ({ id: x.id, phoneE164: x.phone, reason: x.reason, at: new Date(x.at), by: x.by }));
}

/** Numéros « suspects » (CdC §6.4) : au moins `threshold` réservations expirées, pas encore bloqués. L'administrateur décide. */
export async function listSuspectNumbers(client: Client, threshold: number): Promise<SuspectNumber[]> {
  const r = await q(client).execute<{ id: string; phone: string; n: number }>(sql`
    SELECT c.id, c.phone_e164 AS phone, count(*)::int AS n
    FROM customers c JOIN orders o ON o.customer_id = c.id AND o.status = 'interrupted' AND o.interrupted_reason = 'expired'
    WHERE c.blocked_at IS NULL
    GROUP BY c.id, c.phone_e164
    HAVING count(*) >= ${threshold}
    ORDER BY count(*) DESC, c.phone_e164
    LIMIT 50`);
  return r.rows.map((x) => ({ id: x.id, phoneE164: x.phone, expired: x.n }));
}

export type BlockResult = { ok: true } | { ok: false; message: string };

/** Bloque un numéro (créé s'il n'a jamais commandé). Motif obligatoire ; auteur et motif au journal d'audit. */
export async function blockNumberInTx(tx: TxClient, actorId: string, phoneE164: string, reason: string): Promise<BlockResult> {
  const found = await tx.execute<{ id: string; blocked_at: Date | null }>(sql`
    INSERT INTO customers (phone_e164) VALUES (${phoneE164})
    ON CONFLICT (phone_e164) DO UPDATE SET phone_e164 = EXCLUDED.phone_e164
    RETURNING id, blocked_at`);
  const customer = found.rows[0];
  if (customer.blocked_at) return { ok: false, message: "Ce numéro est déjà bloqué." };
  await tx.execute(sql`UPDATE customers SET blocked_at = now(), blocked_by = ${actorId}, blocked_reason = ${reason} WHERE id = ${customer.id}`);
  await tx.insert(auditLog).values({ actorId, action: "customer.block", entityType: "customer", entityId: customer.id, diff: { reason } });
  return { ok: true };
}

/** Débloque un numéro : le motif du déblocage est obligatoire et reste au journal d'audit avec l'ancien motif. */
export async function unblockNumberInTx(tx: TxClient, actorId: string, customerId: string, reason: string): Promise<BlockResult> {
  const found = await tx.execute<{ blocked_at: Date | null; blocked_reason: string | null }>(sql`SELECT blocked_at, blocked_reason FROM customers WHERE id = ${customerId} FOR UPDATE`);
  const customer = found.rows[0];
  if (!customer) return { ok: false, message: "Numéro introuvable." };
  if (!customer.blocked_at) return { ok: false, message: "Ce numéro n’est pas bloqué." };
  await tx.execute(sql`UPDATE customers SET blocked_at = NULL, blocked_by = NULL, blocked_reason = NULL WHERE id = ${customerId}`);
  await tx.insert(auditLog).values({ actorId, action: "customer.unblock", entityType: "customer", entityId: customerId, diff: { reason, previousReason: customer.blocked_reason } });
  return { ok: true };
}
