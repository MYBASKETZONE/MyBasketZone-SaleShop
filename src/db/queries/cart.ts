import { and, eq, sql } from "drizzle-orm";

import { type Db, getDb, type TxClient, withTransaction } from "@/db/client";
import { findPromoByCode, findPromoById } from "@/db/queries/promo";
import { cartItems, carts } from "@/db/schema";
import { checkAddToCart } from "@/lib/rules/cart";
import { evaluatePromo, PROMO_MESSAGES, type PromoCode, type PromoLine } from "@/lib/rules/promo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CartLine = {
  itemId: string;
  /** Identifiant de ce qui est réservé : la pointure (vente en stock) ou le quota (précommande). */
  sourceId: string;
  /** Vente en stock : la pointure ; null pour une paire de précommande. */
  productSizeId: string | null;
  /** Précommande : le quota (campagne × modèle × pointure) ; null pour une paire en stock. */
  quotaId: string | null;
  /** Précommande : la campagne (une commande ne porte que sur une campagne). */
  campaign: { id: string; name: string; slug: string; allowPromo: boolean } | null;
  /** Précommande : prix du catalogue, affiché barré à côté du prix spécial. */
  regularPriceFcfa: number | null;
  productId: string;
  slug: string;
  name: string;
  brand: string;
  sizeX10: number;
  priceFcfa: number;
  imageUrl: string | null;
  /** Paires disponibles de cette pointure, en direct (toutes lignes du panier confondues). */
  available: number;
  /** Produit retiré de la vente depuis l'ajout (masqué, archivé, pointure décochée, ou campagne plus ouverte). */
  withdrawn: boolean;
};

/** Nombre de paires dans le panier (en-tête du site). */
export async function getCartCount(tokenHash: string | null): Promise<number> {
  if (!tokenHash) return 0;
  const [row] = await getDb()
    .select({ n: sql<number>`count(${cartItems.id})::int` })
    .from(carts)
    .innerJoin(cartItems, eq(cartItems.cartId, carts.id))
    .where(eq(carts.tokenHash, tokenHash));
  return row?.n ?? 0;
}

/** Lignes du panier, dans l'ordre d'ajout, avec la disponibilité en direct. */
export async function getCartLines(tokenHash: string | null, client: Db | TxClient = getDb()): Promise<CartLine[]> {
  if (!tokenHash) return [];
  // Même interface `execute` sur les deux clients : permet de tester dans une transaction annulée.
  const result = await (client as Db).execute<{
    item_id: string;
    product_size_id: string | null;
    quota_id: string | null;
    campaign_id: string | null;
    campaign_name: string | null;
    campaign_slug: string | null;
    campaign_allow_promo: boolean | null;
    regular_price: number | null;
    product_id: string;
    slug: string;
    name: string;
    brand: string;
    size_x10: number;
    price: number;
    image_url: string | null;
    available: number;
    withdrawn: boolean;
  }>(sql`
    SELECT * FROM (
      SELECT ci.id AS item_id, ps.id AS product_size_id, NULL::uuid AS quota_id,
             NULL::uuid AS campaign_id, NULL::text AS campaign_name, NULL::text AS campaign_slug, NULL::boolean AS campaign_allow_promo, NULL::int AS regular_price,
             p.id AS product_id, p.slug, p.name, b.name AS brand, ps.size_x10, p.sale_price_fcfa AS price,
             (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image_url,
             GREATEST(0, ps.stock - ps.sold - (
               SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
               WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
                 AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
             ))::int AS available,
             (p.is_hidden OR p.archived_at IS NOT NULL OR NOT ps.offered) AS withdrawn,
             ci.created_at AS added_at, ci.id AS sort_id
      FROM carts c
      JOIN cart_items ci ON ci.cart_id = c.id
      JOIN product_sizes ps ON ps.id = ci.product_size_id
      JOIN products p ON p.id = ps.product_id
      JOIN brands b ON b.id = p.brand_id
      WHERE c.token_hash = ${tokenHash}
      UNION ALL
      SELECT ci.id, NULL::uuid, q.id,
             pc.id, pc.name, pc.slug, pc.allow_promo, p.sale_price_fcfa,
             p.id, p.slug, p.name, b.name, q.size_x10, cp.price_fcfa,
             (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1),
             GREATEST(0, q.quota
               - (SELECT count(*)::int FROM order_items oi WHERE oi.quota_id = q.id AND oi.state = 'sold')
               - (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
                    WHERE oi.quota_id = q.id AND oi.state = 'reserved' AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp())
             )::int,
             NOT (pc.status = 'active' AND pc.starts_at <= clock_timestamp() AND pc.ends_at > clock_timestamp() AND p.archived_at IS NULL),
             ci.created_at, ci.id
      FROM carts c
      JOIN cart_items ci ON ci.cart_id = c.id
      JOIN preorder_quotas q ON q.id = ci.quota_id
      JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
      JOIN preorder_campaigns pc ON pc.id = cp.campaign_id
      JOIN products p ON p.id = cp.product_id
      JOIN brands b ON b.id = p.brand_id
      WHERE c.token_hash = ${tokenHash}
    ) lines
    ORDER BY added_at, sort_id`);
  return result.rows.map((r) => ({
    itemId: r.item_id,
    sourceId: (r.quota_id ?? r.product_size_id)!,
    productSizeId: r.product_size_id,
    quotaId: r.quota_id,
    campaign: r.campaign_id ? { id: r.campaign_id, name: r.campaign_name!, slug: r.campaign_slug!, allowPromo: r.campaign_allow_promo === true } : null,
    regularPriceFcfa: r.regular_price,
    productId: r.product_id,
    slug: r.slug,
    name: r.name,
    brand: r.brand,
    sizeX10: r.size_x10,
    priceFcfa: r.price,
    imageUrl: r.image_url,
    available: r.available,
    withdrawn: r.withdrawn,
  }));
}

export type AddToCartResult =
  | { ok: true; count: number }
  | { ok: false; reason: "cart_full" | "over_limit" | "size_unavailable" | "not_enough_stock" | "campaign_closed" | "invalid" };

/**
 * Ajoute une paire au panier. `tokenHash` null : un panier est créé avec `newTokenHash`.
 * Le panier est verrouillé (FOR UPDATE) : deux ajouts simultanés ne dépassent pas 3 paires.
 */
export function addToCart(
  input: { tokenHash: string | null; newTokenHash: () => Promise<string>; productSizeId: string; quantity?: number },
): Promise<AddToCartResult> {
  if (!UUID.test(input.productSizeId)) return Promise.resolve({ ok: false, reason: "invalid" });
  return withTransaction((tx) => addToCartInTx(tx, input));
}

export async function addToCartInTx(
  tx: TxClient,
  input: { tokenHash: string | null; newTokenHash: () => Promise<string>; productSizeId: string; quantity?: number },
): Promise<AddToCartResult> {
  // Pointure vendable ? (visible, proposée) et disponibilité en direct.
  const found = await tx.execute<{ available: number }>(sql`
    SELECT GREATEST(0, ps.stock - ps.sold - (
             SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
               AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
           ))::int AS available
    FROM product_sizes ps JOIN products p ON p.id = ps.product_id
    WHERE ps.id = ${input.productSizeId} AND ps.offered AND NOT p.is_hidden AND p.archived_at IS NULL`);
  if (found.rows.length === 0) return { ok: false, reason: "invalid" };
  const { available } = found.rows[0];

  let cartId: string | undefined;
  if (input.tokenHash) {
    const locked = await tx.execute<{ id: string }>(
      sql`SELECT id FROM carts WHERE token_hash = ${input.tokenHash} FOR UPDATE`,
    );
    cartId = locked.rows[0]?.id;
  }
  let pairsInCart = 0;
  let sameSizeInCart = 0;
  if (cartId) {
    const counts = await tx.execute<{ total: number; same: number }>(sql`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE product_size_id = ${input.productSizeId})::int AS same
      FROM cart_items WHERE cart_id = ${cartId}`);
    pairsInCart = counts.rows[0].total;
    sameSizeInCart = counts.rows[0].same;
  }

  const quantity = input.quantity ?? 1;
  const check = checkAddToCart({ pairsInCart, sameSizeInCart, available, quantity });
  if (!check.ok) return check;

  if (!cartId) {
    // Le cookie est créé seulement ici : pas de panier fantôme pour une requête refusée.
    const tokenHash = await input.newTokenHash();
    const [created] = await tx.insert(carts).values({ tokenHash }).returning({ id: carts.id });
    cartId = created.id;
  }
  // `clock_timestamp()` : l'ordre d'ajout reste exact même si plusieurs ajouts partagent une transaction.
  for (let i = 0; i < quantity; i++) {
    await tx.insert(cartItems).values({ cartId, productSizeId: input.productSizeId, createdAt: sql`clock_timestamp()` });
  }
  await tx.update(carts).set({ lastSeenAt: sql`now()` }).where(eq(carts.id, cartId));
  return { ok: true, count: pairsInCart + quantity };
}

/**
 * Ajoute une paire de PRÉCOMMANDE au panier (decisions.md : le panier peut contenir précommande et stock, c'est la
 * commande qui les sépare). Même verrou du panier que pour le stock : jamais plus de 3 paires.
 */
export function addQuotaToCart(
  input: { tokenHash: string | null; newTokenHash: () => Promise<string>; quotaId: string; quantity?: number },
): Promise<AddToCartResult> {
  if (!UUID.test(input.quotaId)) return Promise.resolve({ ok: false, reason: "invalid" });
  return withTransaction((tx) => addQuotaToCartInTx(tx, input));
}

export async function addQuotaToCartInTx(
  tx: TxClient,
  input: { tokenHash: string | null; newTokenHash: () => Promise<string>; quotaId: string; quantity?: number },
): Promise<AddToCartResult> {
  const found = await tx.execute<{ available: number; open: boolean }>(sql`
    SELECT GREATEST(0, q.quota
             - (SELECT count(*)::int FROM order_items oi WHERE oi.quota_id = q.id AND oi.state = 'sold')
             - (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  WHERE oi.quota_id = q.id AND oi.state = 'reserved' AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp())
           )::int AS available,
           (pc.status = 'active' AND pc.starts_at <= clock_timestamp() AND pc.ends_at > clock_timestamp() AND p.archived_at IS NULL) AS open
    FROM preorder_quotas q
    JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
    JOIN preorder_campaigns pc ON pc.id = cp.campaign_id
    JOIN products p ON p.id = cp.product_id
    WHERE q.id = ${input.quotaId} AND pc.status <> 'draft'`);
  if (found.rows.length === 0) return { ok: false, reason: "invalid" };
  if (!found.rows[0].open) return { ok: false, reason: "campaign_closed" };
  const { available } = found.rows[0];

  let cartId: string | undefined;
  if (input.tokenHash) {
    const locked = await tx.execute<{ id: string }>(sql`SELECT id FROM carts WHERE token_hash = ${input.tokenHash} FOR UPDATE`);
    cartId = locked.rows[0]?.id;
  }
  let pairsInCart = 0;
  let sameInCart = 0;
  if (cartId) {
    const counts = await tx.execute<{ total: number; same: number }>(sql`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE quota_id = ${input.quotaId})::int AS same
      FROM cart_items WHERE cart_id = ${cartId}`);
    pairsInCart = counts.rows[0].total;
    sameInCart = counts.rows[0].same;
  }
  const quantity = input.quantity ?? 1;
  const check = checkAddToCart({ pairsInCart, sameSizeInCart: sameInCart, available, quantity });
  if (!check.ok) return check;

  if (!cartId) {
    const tokenHash = await input.newTokenHash();
    const [created] = await tx.insert(carts).values({ tokenHash }).returning({ id: carts.id });
    cartId = created.id;
  }
  for (let i = 0; i < quantity; i++) {
    await tx.insert(cartItems).values({ cartId, quotaId: input.quotaId, createdAt: sql`clock_timestamp()` });
  }
  await tx.update(carts).set({ lastSeenAt: sql`now()` }).where(eq(carts.id, cartId));
  return { ok: true, count: pairsInCart + quantity };
}

/**
 * Amène une ligne du panier (une pointure, ou un quota) à la quantité voulue. Absolu et rejouable : plusieurs clics
 * rapides ne se contredisent pas. Retirer est toujours permis ; ajouter repasse par les contrôles habituels
 * (3 paires au maximum, disponible), sous le même verrou du panier.
 */
export async function setCartQuantityInTx(
  tx: TxClient,
  input: { tokenHash: string; sourceId: string; preorder: boolean; quantity: number },
): Promise<AddToCartResult> {
  const cart = (await tx.execute<{ id: string }>(sql`SELECT id FROM carts WHERE token_hash = ${input.tokenHash} FOR UPDATE`)).rows[0];
  if (!cart) return { ok: false, reason: "invalid" };
  const column = input.preorder ? sql`quota_id` : sql`product_size_id`;
  const current = (await tx.execute<{ id: string }>(sql`SELECT id FROM cart_items WHERE cart_id = ${cart.id} AND ${column} = ${input.sourceId} ORDER BY created_at, id`)).rows;
  if (current.length === 0) return { ok: false, reason: "invalid" };
  if (input.quantity < current.length) {
    const drop = current.slice(input.quantity).map((r) => r.id);
    await tx.delete(cartItems).where(sql`${cartItems.id} IN (${sql.join(drop.map((id) => sql`${id}`), sql`, `)})`);
  } else if (input.quantity > current.length) {
    const base = { tokenHash: input.tokenHash, newTokenHash: async () => input.tokenHash, quantity: input.quantity - current.length };
    return input.preorder ? addQuotaToCartInTx(tx, { ...base, quotaId: input.sourceId }) : addToCartInTx(tx, { ...base, productSizeId: input.sourceId });
  }
  const total = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM cart_items WHERE cart_id = ${cart.id}`);
  return { ok: true, count: total.rows[0].n };
}

export async function removeCartItem(tokenHash: string | null, itemId: string): Promise<void> {
  if (!tokenHash || !UUID.test(itemId)) return;
  await withTransaction(async (tx) => {
    const [cart] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.tokenHash, tokenHash));
    if (!cart) return;
    await tx.delete(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cart.id)));
  });
}

/** Retire seulement ces lignes (la commande ne porte que sur un lot : le reste du panier est conservé). */
export async function removeCartItems(tx: TxClient, tokenHash: string, itemIds: string[]): Promise<void> {
  const ids = itemIds.filter((id) => UUID.test(id));
  if (ids.length === 0) return;
  const [cart] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.tokenHash, tokenHash));
  if (!cart) return;
  await tx.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), sql`${cartItems.id} IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`));
}

/** Vide le panier (après une commande réservée). */
export async function emptyCart(tx: TxClient, tokenHash: string): Promise<void> {
  const [cart] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.tokenHash, tokenHash));
  if (cart) await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
}

/* ------------------------------------------------------------- code promo */

/** Les lignes du panier vues par les règles de code promo. */
export function toPromoLines(lines: readonly CartLine[]): PromoLine[] {
  return lines.map((l) => ({
    key: l.itemId,
    productId: l.productId,
    priceFcfa: l.priceFcfa,
    preorder: l.campaign ? { campaignAllowsPromo: l.campaign.allowPromo } : null,
  }));
}

/** Code enregistré sur le panier (relu à chaque affichage : dates et utilisations changent) et paire choisie. */
export async function getCartPromo(tokenHash: string | null, client: Db | TxClient = getDb()): Promise<{ promo: PromoCode; wantedItemId: string | null } | null> {
  if (!tokenHash) return null;
  const [cart] = await (client as Db).select({ codeId: carts.promoCodeId, itemId: carts.promoCartItemId }).from(carts).where(eq(carts.tokenHash, tokenHash));
  if (!cart?.codeId) return null;
  const promo = await findPromoById(client, cart.codeId);
  return promo ? { promo, wantedItemId: cart.itemId } : null;
}

/** Enregistre un code sur le panier s'il s'applique à au moins une paire. Il ne réserve aucune utilisation. */
export async function applyCartPromoInTx(tx: TxClient, tokenHash: string, text: string, now: Date): Promise<{ ok: true; code: string } | { ok: false; message: string }> {
  const lines = await getCartLines(tokenHash, tx);
  if (lines.length === 0) return { ok: false, message: "Votre panier est vide." };
  const promo = await findPromoByCode(tx, text);
  const evaluation = evaluatePromo(promo, toPromoLines(lines), now);
  if (!evaluation.ok) return { ok: false, message: PROMO_MESSAGES[evaluation.reason] };
  await tx.update(carts).set({ promoCodeId: promo!.id, promoCartItemId: evaluation.targetKey, lastSeenAt: sql`now()` }).where(eq(carts.tokenHash, tokenHash));
  return { ok: true, code: promo!.code };
}

/** Choix de la paire remisée (elle doit appartenir à ce panier). */
export async function chooseCartPromoItem(tokenHash: string | null, itemId: string, client?: TxClient): Promise<void> {
  if (!tokenHash || !UUID.test(itemId)) return;
  const run = async (tx: TxClient) => {
    await tx.execute(sql`
      UPDATE carts SET promo_cart_item_id = ${itemId}
      WHERE token_hash = ${tokenHash} AND EXISTS (SELECT 1 FROM cart_items ci WHERE ci.id = ${itemId} AND ci.cart_id = carts.id)`);
  };
  await (client ? run(client) : withTransaction(run));
}

export async function clearCartPromo(tx: TxClient, tokenHash: string): Promise<void> {
  await tx.update(carts).set({ promoCodeId: null, promoCartItemId: null }).where(eq(carts.tokenHash, tokenHash));
}
