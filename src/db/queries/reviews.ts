import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { auditLog, orderEvents, reviewItems, reviews } from "@/db/schema";
import {
  canEditReview, detectFlags, editableUntil, type Fit, type HiddenReason, reviewerName, type ReviewStatus, type ReviewValues, reviewTexts, statusForFlags,
} from "@/lib/rules/review";

type Client = Db | TxClient;
const q = (c: Client) => c as Db;

export type OwnReview = {
  id: string;
  status: ReviewStatus;
  orderRating: number;
  orderComment: string | null;
  editableUntil: string;
  items: { orderItemId: string; rating: number; fit: Fit; comment: string | null }[];
};

/** Avis de la commande, vu par son auteur (lien de suivi). */
export async function getReviewForOrder(client: Client, orderId: string): Promise<OwnReview | null> {
  const r = await q(client).execute<{ id: string; status: ReviewStatus; order_rating: number; order_comment: string | null; editable_until: Date | string }>(sql`
    SELECT id, status, order_rating, order_comment, editable_until FROM reviews WHERE order_id = ${orderId}`);
  const row = r.rows[0];
  if (!row) return null;
  const items = await q(client).execute<{ order_item_id: string; rating: number; fit: Fit; comment: string | null }>(sql`
    SELECT order_item_id, rating, fit, comment FROM review_items WHERE review_id = ${row.id}`);
  return {
    id: row.id,
    status: row.status,
    orderRating: row.order_rating,
    orderComment: row.order_comment,
    editableUntil: new Date(row.editable_until).toISOString(),
    items: items.rows.map((i) => ({ orderItemId: i.order_item_id, rating: i.rating, fit: i.fit, comment: i.comment })),
  };
}

export type SubmitResult =
  | { ok: true; status: "published" | "pending"; created: boolean; reviewId: string; reference: string }
  | { ok: false; reason: "not_found" | "not_delivered" | "invalid_items" | "closed" };

/** Paires évaluables : celles de la commande livrée encore « vendues » (ni échangées, ni annulées). */
export async function listReviewableItemIds(client: Client, orderId: string): Promise<string[]> {
  const r = await q(client).execute<{ id: string }>(sql`SELECT id FROM order_items WHERE order_id = ${orderId} AND state = 'sold' ORDER BY created_at, id`);
  return r.rows.map((x) => x.id);
}

/**
 * Crée ou modifie l'avis d'une commande LIVRÉE. Les filtres (lien, numéro, mot interdit) sont rejoués à chaque envoi :
 * sans alerte l'avis est publié tout de suite, sinon il attend la décision de l'équipe. Modifiable 60 jours après la première
 * publication, sauf s'il a été rejeté ou masqué. `validate` reçoit les paires évaluables et renvoie les valeurs nettoyées.
 */
export async function submitReviewInTx(
  tx: TxClient,
  orderId: string,
  validate: (reviewableIds: string[]) => { ok: true; values: ReviewValues } | { ok: false },
  now: Date = new Date(),
): Promise<SubmitResult> {
  const found = await tx.execute<{ status: string; reference: string }>(sql`SELECT status, reference FROM orders WHERE id = ${orderId} FOR UPDATE`);
  const order = found.rows[0];
  if (!order) return { ok: false, reason: "not_found" };
  if (order.status !== "delivered") return { ok: false, reason: "not_delivered" };
  const ids = await listReviewableItemIds(tx, orderId);
  const checked = validate(ids);
  if (!checked.ok || ids.length === 0) return { ok: false, reason: "invalid_items" };
  const values = checked.values;

  const [config] = (await tx.execute<{ words: string[] }>(sql`SELECT forbidden_words AS words FROM settings LIMIT 1`)).rows;
  const flags = detectFlags(reviewTexts(values), config?.words ?? []);
  const status = statusForFlags(flags);

  const existing = (await tx.execute<{ id: string; status: ReviewStatus; editable_until: Date | string; published_at: Date | string | null }>(sql`
    SELECT id, status, editable_until, published_at FROM reviews WHERE order_id = ${orderId} FOR UPDATE`)).rows[0];

  let reviewId: string;
  if (existing) {
    if (!canEditReview({ status: existing.status, editableUntil: new Date(existing.editable_until) }, now)) return { ok: false, reason: "closed" };
    reviewId = existing.id;
    await tx.execute(sql`
      UPDATE reviews SET order_rating = ${values.orderRating}, order_comment = ${values.orderComment}, status = ${status}::review_status,
             filter_flags = ${flags.length > 0 ? sql`ARRAY[${sql.join(flags.map((f) => sql`${f}`), sql`, `)}]::text[]` : sql`'{}'::text[]`},
             published_at = CASE WHEN ${status} = 'published' THEN COALESCE(published_at, ${now.toISOString()}::timestamptz) ELSE published_at END,
             moderated_by = NULL, moderated_at = NULL, updated_at = now()
      WHERE id = ${reviewId}`);
    await tx.execute(sql`DELETE FROM review_items WHERE review_id = ${reviewId}`);
  } else {
    const [row] = await tx
      .insert(reviews)
      .values({
        orderId, orderRating: values.orderRating, orderComment: values.orderComment, status, filterFlags: flags,
        publishedAt: status === "published" ? now : null, editableUntil: editableUntil(now),
      })
      .returning({ id: reviews.id });
    reviewId = row.id;
  }
  await tx.insert(reviewItems).values(values.items.map((i) => ({ reviewId, orderItemId: i.orderItemId, rating: i.rating, comment: i.comment, fit: i.fit })));
  await tx.insert(orderEvents).values({ orderId, type: existing ? "review_updated" : "review_created", actorId: null, data: { status, flags } });
  return { ok: true, status, created: !existing, reviewId, reference: order.reference };
}

export type AdminReviewItem = { productName: string; sizeX10: number; rating: number; fit: Fit; comment: string | null };
export type AdminReview = {
  id: string;
  status: ReviewStatus;
  reference: string;
  reviewer: string;
  at: string;
  orderRating: number;
  orderComment: string | null;
  flags: string[];
  hiddenReason: HiddenReason | null;
  moderatedBy: string | null;
  items: AdminReviewItem[];
};

export type ReviewOverview = {
  reviews: AdminReview[];
  counts: Record<ReviewStatus, number>;
  /** Notes des paires des avis publiés. */
  ratings: number[];
  publishedReviews: number;
  fits: Record<Fit, number>;
  forbiddenWords: string[];
};

/** Tous les avis pour la modération (les plus récents d'abord), avec la note moyenne et la répartition des tailles. */
export async function getReviewOverview(client: Client): Promise<ReviewOverview> {
  const rows = await q(client).execute<{
    id: string; status: ReviewStatus; reference: string; first_name: string; last_name: string; created_at: Date | string;
    order_rating: number; order_comment: string | null; flags: string[]; hidden_reason: HiddenReason | null; moderator: string | null;
  }>(sql`
    SELECT r.id, r.status, o.reference, o.first_name, o.last_name, r.created_at, r.order_rating, r.order_comment,
           r.filter_flags AS flags, r.hidden_reason, u.name AS moderator
    FROM reviews r JOIN orders o ON o.id = r.order_id LEFT JOIN "user" u ON u.id = r.moderated_by
    ORDER BY r.created_at DESC LIMIT 300`);
  const items = await q(client).execute<{ review_id: string; product_name: string; size_x10: number; rating: number; fit: Fit; comment: string | null }>(sql`
    SELECT ri.review_id, oi.product_name, oi.size_x10, ri.rating, ri.fit, ri.comment
    FROM review_items ri JOIN order_items oi ON oi.id = ri.order_item_id
    WHERE ri.review_id IN (SELECT id FROM reviews ORDER BY created_at DESC LIMIT 300)
    ORDER BY oi.created_at, oi.id`);
  const [config] = (await q(client).execute<{ words: string[] }>(sql`SELECT forbidden_words AS words FROM settings LIMIT 1`)).rows;
  const byReview = new Map<string, AdminReviewItem[]>();
  for (const i of items.rows) {
    const list = byReview.get(i.review_id) ?? [];
    list.push({ productName: i.product_name, sizeX10: i.size_x10, rating: i.rating, fit: i.fit, comment: i.comment });
    byReview.set(i.review_id, list);
  }
  const list: AdminReview[] = rows.rows.map((r) => ({
    id: r.id, status: r.status, reference: r.reference, reviewer: reviewerName(r.first_name, r.last_name), at: new Date(r.created_at).toISOString(),
    orderRating: r.order_rating, orderComment: r.order_comment, flags: r.flags, hiddenReason: r.hidden_reason, moderatedBy: r.moderator,
    items: byReview.get(r.id) ?? [],
  }));
  const counts: Record<ReviewStatus, number> = { pending: 0, published: 0, rejected: 0, hidden: 0 };
  const fits: Record<Fit, number> = { small: 0, normal: 0, large: 0 };
  const ratings: number[] = [];
  for (const r of list) {
    counts[r.status] += 1;
    if (r.status !== "published") continue;
    for (const i of r.items) {
      ratings.push(i.rating);
      fits[i.fit] += 1;
    }
  }
  return { reviews: list, counts, ratings, publishedReviews: counts.published, fits, forbiddenWords: config?.words ?? [] };
}

export type ModerationAction = { type: "publish" } | { type: "reject" } | { type: "hide"; reason: HiddenReason };
export type ModerationResult = { ok: true; invalidateCatalog: boolean } | { ok: false; reason: "not_found" | "wrong_state" };

/**
 * Décision de l'équipe : publier ou rejeter un avis en attente ; masquer un avis publié avec un motif obligatoire.
 * Rejeté ≠ masqué (decisions.md §8). Le changement d'état est conditionné à l'état actuel : deux décisions simultanées
 * ne s'écrasent pas.
 */
export async function moderateReviewInTx(tx: TxClient, actorId: string, reviewId: string, action: ModerationAction, now: Date = new Date()): Promise<ModerationResult> {
  const from = action.type === "hide" ? "published" : "pending";
  const to = action.type === "publish" ? "published" : action.type === "reject" ? "rejected" : "hidden";
  const updated = await tx.execute<{ id: string }>(sql`
    UPDATE reviews SET status = ${to}::review_status,
           hidden_reason = ${action.type === "hide" ? action.reason : null}::hidden_reason,
           moderated_by = ${actorId}, moderated_at = ${now.toISOString()}::timestamptz,
           published_at = CASE WHEN ${to} = 'published' THEN COALESCE(published_at, ${now.toISOString()}::timestamptz) ELSE published_at END,
           updated_at = now()
    WHERE id = ${reviewId} AND status = ${from}::review_status
    RETURNING id`);
  if (updated.rows.length === 0) {
    const exists = await tx.execute(sql`SELECT 1 FROM reviews WHERE id = ${reviewId}`);
    return { ok: false, reason: exists.rows.length === 0 ? "not_found" : "wrong_state" };
  }
  await tx.insert(auditLog).values({
    actorId, action: `review.${action.type}`, entityType: "review", entityId: reviewId, diff: action.type === "hide" ? { reason: action.reason } : null,
  });
  return { ok: true, invalidateCatalog: action.type !== "reject" };
}

export type ProductReview = { id: string; reviewer: string; at: string; sizeX10: number; rating: number; fit: Fit; comment: string | null };
export type ProductReviews = { count: number; average: string | null; fits: Record<Fit, number>; list: ProductReview[] };

/** Avis publiés d'un modèle (jamais ceux en attente, rejetés ou masqués), les plus récents d'abord. */
export async function getProductReviews(client: Client, productId: string, limit = 20): Promise<ProductReviews> {
  const rows = await q(client).execute<{ id: string; first_name: string; last_name: string; published_at: Date | string; size_x10: number; rating: number; fit: Fit; comment: string | null }>(sql`
    SELECT ri.id, o.first_name, o.last_name, r.published_at, oi.size_x10, ri.rating, ri.fit, ri.comment
    FROM review_items ri
    JOIN reviews r ON r.id = ri.review_id AND r.status = 'published'
    JOIN order_items oi ON oi.id = ri.order_item_id
    JOIN orders o ON o.id = r.order_id
    WHERE oi.product_id = ${productId}
    ORDER BY r.published_at DESC, ri.id`);
  const fits: Record<Fit, number> = { small: 0, normal: 0, large: 0 };
  for (const r of rows.rows) fits[r.fit] += 1;
  const all = rows.rows.map((r) => r.rating);
  const avg = all.length ? (Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10).toFixed(1).replace(".", ",") : null;
  return {
    count: rows.rows.length,
    average: avg,
    fits,
    list: rows.rows.slice(0, limit).map((r) => ({ id: r.id, reviewer: reviewerName(r.first_name, r.last_name), at: new Date(r.published_at).toISOString(), sizeX10: r.size_x10, rating: r.rating, fit: r.fit, comment: r.comment })),
  };
}
