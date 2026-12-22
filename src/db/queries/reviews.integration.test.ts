/** Avis vérifiés, contre la base Neon de .env.local, dans des transactions ANNULÉES : rien n'est écrit. */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { handOverInTx, markDeliveredInTx, validatePaymentInTx } from "@/db/queries/order-actions";
import { getProductReviews, getReviewForOrder, getReviewOverview, listReviewableItemIds, moderateReviewInTx, submitReviewInTx } from "@/db/queries/reviews";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { brands, categories, productSizes, products, reviews } from "@/db/schema";
import { validateReview } from "@/lib/rules/review";

class Rollback extends Error {}
async function inRollback(fn: (tx: TxClient, actorId: string) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      const [u] = (await tx.execute<{ id: string }>(sql`SELECT id FROM "user" LIMIT 1`)).rows;
      await fn(tx, u.id);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function deliveredOrder(tx: TxClient, actorId: string, pairs = 2) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx.insert(products).values({ slug: `p-${tag}`, name: `Avis ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 65_000, purchasePriceFcfa: 40_000, isHidden: false }).returning({ id: products.id });
  const sizeIds: string[] = [];
  for (let i = 0; i < pairs; i++) {
    const [s] = await tx.insert(productSizes).values({ productId: p.id, sizeX10: 410 + i * 10, stock: 2 }).returning({ id: productSizes.id });
    sizeIds.push(s.id);
  }
  const r = await reserveOrderInTx(tx, { phoneE164: phone(), firstName: "Fifamè", lastName: "Dossou", deviceId: randomUUID(), productSizeIds: sizeIds });
  if (!r.ok) throw new Error(`échec : ${r.reason}`);
  await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
  await handOverInTx(tx, { orderId: r.orderId, actorId });
  await markDeliveredInTx(tx, { orderId: r.orderId, actorId });
  return { orderId: r.orderId, productId: p.id };
}

const form = (ids: string[], comment: string | null = "Très bien", orderComment: string | null = null) => ({
  items: ids.map((id, i) => ({ orderItemId: id, rating: 5 - i, fit: "normal", comment })),
  orderRating: 5,
  orderComment,
});
const submit = (tx: TxClient, orderId: string, input: ReturnType<typeof form> | ((ids: string[]) => ReturnType<typeof form>), now?: Date) =>
  submitReviewInTx(tx, orderId, (ids) => {
    const v = validateReview(typeof input === "function" ? input(ids) : input, ids);
    return v.ok ? v : { ok: false };
  }, now);

describe("avis d'un client", () => {
  it("une commande non livrée ne peut pas être évaluée", async () => {
    await inRollback(async (tx) => {
      const tag = randomUUID().slice(0, 8);
      const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
      const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
      const [p] = await tx.insert(products).values({ slug: `p-${tag}`, name: `Non livré ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 1000, purchasePriceFcfa: 500, isHidden: false }).returning({ id: products.id });
      const [s] = await tx.insert(productSizes).values({ productId: p.id, sizeX10: 420, stock: 1 }).returning({ id: productSizes.id });
      const r = await reserveOrderInTx(tx, { phoneE164: phone(), firstName: "A", lastName: "B", deviceId: randomUUID(), productSizeIds: [s.id] });
      if (!r.ok) throw new Error("échec");
      expect(await submit(tx, r.orderId, () => form([], null))).toEqual({ ok: false, reason: "not_delivered" });
    });
  });

  it("un avis propre est publié tout de suite, avec une note et une taille par paire", async () => {
    await inRollback(async (tx, actorId) => {
      const { orderId, productId } = await deliveredOrder(tx, actorId);
      const res = await submit(tx, orderId, (ids) => form(ids));
      expect(res).toMatchObject({ ok: true, status: "published", created: true });
      const own = await getReviewForOrder(tx, orderId);
      expect(own).toMatchObject({ status: "published", orderRating: 5 });
      expect(own?.items).toHaveLength(2);
      const pub = await getProductReviews(tx, productId);
      expect(pub).toMatchObject({ count: 2, average: "4,5" });
      expect(pub.list[0].reviewer).toBe("Fifamè D.");
      expect(pub.fits.normal).toBe(2);
    });
  });

  it("un numéro de téléphone met l'avis en attente : il n'apparaît pas sur la fiche produit", async () => {
    await inRollback(async (tx, actorId) => {
      const { orderId, productId } = await deliveredOrder(tx, actorId, 1);
      const res = await submit(tx, orderId, (ids) => form(ids, "Écrivez-moi au 97 12 45 80"));
      expect(res).toMatchObject({ ok: true, status: "pending" });
      const [row] = await tx.select().from(reviews).where(eq(reviews.orderId, orderId));
      expect(row.filterFlags).toEqual(["phone"]);
      expect((await getProductReviews(tx, productId)).count).toBe(0);
    });
  });

  it("modifiable : un texte corrigé est publié, un texte litigieux repasse en attente ; refusé après 60 jours", async () => {
    await inRollback(async (tx, actorId) => {
      const { orderId } = await deliveredOrder(tx, actorId, 1);
      const t0 = new Date();
      await submit(tx, orderId, (ids) => form(ids, "arnaque"), t0);
      expect((await getReviewForOrder(tx, orderId))?.status).toBe("pending");
      expect(await submit(tx, orderId, (ids) => form(ids, "Finalement très bien"), t0)).toMatchObject({ ok: true, status: "published", created: false });
      expect(await submit(tx, orderId, (ids) => form(ids, "contrefaçon"), t0)).toMatchObject({ ok: true, status: "pending" });
      const later = new Date(t0.getTime() + 61 * 86_400_000);
      expect(await submit(tx, orderId, (ids) => form(ids, "ok"), later)).toEqual({ ok: false, reason: "closed" });
    });
  });

  it("un avis rejeté ne se modifie plus ; une note invalide est refusée", async () => {
    await inRollback(async (tx, actorId) => {
      const { orderId } = await deliveredOrder(tx, actorId, 1);
      expect(await submit(tx, orderId, (ids) => ({ ...form(ids), orderRating: 9 }))).toEqual({ ok: false, reason: "invalid_items" });
      const sent = await submit(tx, orderId, (ids) => form(ids, "escroc"));
      if (!sent.ok) throw new Error("envoi attendu");
      await moderateReviewInTx(tx, actorId, sent.reviewId, { type: "reject" });
      expect(await submit(tx, orderId, (ids) => form(ids, "poli"))).toEqual({ ok: false, reason: "closed" });
      expect(await listReviewableItemIds(tx, orderId)).toHaveLength(1);
    });
  });
});

describe("modération", () => {
  it("publier un avis en attente, puis le masquer avec un motif", async () => {
    await inRollback(async (tx, actorId) => {
      const { orderId, productId } = await deliveredOrder(tx, actorId, 1);
      const sent = await submit(tx, orderId, (ids) => form(ids, "Mon numéro 97 12 45 80"));
      if (!sent.ok) throw new Error("envoi attendu");
      expect(await moderateReviewInTx(tx, actorId, sent.reviewId, { type: "publish" })).toMatchObject({ ok: true });
      expect((await getProductReviews(tx, productId)).count).toBe(1);
      expect(await moderateReviewInTx(tx, actorId, sent.reviewId, { type: "publish" })).toEqual({ ok: false, reason: "wrong_state" });
      expect(await moderateReviewInTx(tx, actorId, sent.reviewId, { type: "hide", reason: "personal_data" })).toMatchObject({ ok: true });
      expect((await getProductReviews(tx, productId)).count).toBe(0);
      const overview = await getReviewOverview(tx);
      expect(overview.reviews.find((r) => r.id === sent.reviewId)).toMatchObject({ status: "hidden", hiddenReason: "personal_data" });
    });
  });

  it("on ne masque pas un avis en attente et on ne rejette pas un avis publié", async () => {
    await inRollback(async (tx, actorId) => {
      const a = await deliveredOrder(tx, actorId, 1);
      const pending = await submit(tx, a.orderId, (ids) => form(ids, "arnaque"));
      const b = await deliveredOrder(tx, actorId, 1);
      const published = await submit(tx, b.orderId, (ids) => form(ids));
      if (!pending.ok || !published.ok) throw new Error("envois attendus");
      expect(await moderateReviewInTx(tx, actorId, pending.reviewId, { type: "hide", reason: "insult" })).toEqual({ ok: false, reason: "wrong_state" });
      expect(await moderateReviewInTx(tx, actorId, published.reviewId, { type: "reject" })).toEqual({ ok: false, reason: "wrong_state" });
      expect(await moderateReviewInTx(tx, actorId, randomUUID(), { type: "publish" })).toEqual({ ok: false, reason: "not_found" });
    });
  });

  it("l'aperçu compte les avis par statut, la note moyenne et les tailles", async () => {
    await inRollback(async (tx, actorId) => {
      const before = await getReviewOverview(tx);
      const a = await deliveredOrder(tx, actorId, 2);
      await submit(tx, a.orderId, (ids) => ({ ...form(ids), items: ids.map((id, i) => ({ orderItemId: id, rating: i === 0 ? 5 : 3, fit: i === 0 ? "small" : "large", comment: null })) }));
      const after = await getReviewOverview(tx);
      expect(after.counts.published).toBe(before.counts.published + 1);
      expect(after.ratings.length).toBe(before.ratings.length + 2);
      expect(after.fits.small).toBe(before.fits.small + 1);
      expect(after.fits.large).toBe(before.fits.large + 1);
    });
  });
});
