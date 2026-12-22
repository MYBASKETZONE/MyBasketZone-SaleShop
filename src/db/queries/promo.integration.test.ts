/** Codes promo, contre la base Neon de .env.local, dans des transactions ANNULÉES : rien n'est écrit. */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { addToCartInTx, applyCartPromoInTx, chooseCartPromoItem, getCartLines, getCartPromo } from "@/db/queries/cart";
import { cancelAfterPaymentInTx, exchangeItemInTx, releaseItemInTx, validatePaymentInTx } from "@/db/queries/order-actions";
import { getOrderDetail } from "@/db/queries/orders-admin";
import { createCampaign, getCampaignQuotas, setCampaignStatus } from "@/db/queries/preorders";
import { getPromoMonthStats, createPromoCode, findPromoById, listPromoCodes, listPromoUses, stopPromoCode } from "@/db/queries/promo";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { brands, categories, ledgerEntries, orderItems, orders, productSizes, products, promoRedemptions } from "@/db/schema";
import type { PromoValues } from "@/lib/rules/promo";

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

async function seedProduct(tx: TxClient, price = 60_000, stock = 5) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx.insert(products).values({ slug: `p-${tag}`, name: `Promo ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: price, purchasePriceFcfa: 30_000, isHidden: false }).returning({ id: products.id });
  const [size] = await tx.insert(productSizes).values({ productId: p.id, sizeX10: 420, stock }).returning({ id: productSizes.id });
  return { productId: p.id, sizeId: size.id };
}

async function makeCode(tx: TxClient, actorId: string, over: Partial<PromoValues> = {}) {
  const code = `T${randomUUID().slice(0, 7).toUpperCase().replace(/-/g, "")}`;
  const r = await createPromoCode(tx, actorId, { code, type: "percent", value: 10, startsAt: new Date(Date.now() - 3_600_000), endsAt: new Date(Date.now() + 86_400_000), maxUses: 10, oneUsePerPhone: true, allowOnPreorder: false, productIds: [], ...over });
  if (!r.ok) throw new Error("création");
  return { id: r.id, code };
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const reserve = (tx: TxClient, over: Partial<Parameters<typeof reserveOrderInTx>[1]>) =>
  reserveOrderInTx(tx, { phoneE164: phone(), firstName: "Afi", lastName: "Kpodo", deviceId: randomUUID(), productSizeIds: [], ...over });
const ok = async (p: ReturnType<typeof reserve>) => {
  const r = await p;
  if (!r.ok) throw new Error(`échec : ${r.reason}`);
  return r;
};
const orderCount = async (tx: TxClient) => (await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM orders`)).rows[0].n;
const expire = (tx: TxClient, orderId: string) => tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${orderId}`);

describe("commande avec code promo", () => {
  it("remise UNE paire (la plus chère par défaut, ou celle choisie), total et utilisation enregistrés", async () => {
    await inRollback(async (tx, actorId) => {
      const cheap = await seedProduct(tx, 40_000);
      const dear = await seedProduct(tx, 80_000);
      const c = await makeCode(tx, actorId);
      const r = await ok(reserve(tx, { productSizeIds: [cheap.sizeId, dear.sizeId], promo: { code: c.code.toLowerCase(), targetSourceId: null } }));
      expect(r.totalFcfa).toBe(112_000); // 120 000 − 10 % de 80 000
      const [o] = await tx.select().from(orders).where(eq(orders.id, r.orderId));
      expect(o).toMatchObject({ subtotalFcfa: 120_000, discountFcfa: 8_000, totalFcfa: 112_000 });
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(items.map((i) => i.discountFcfa).sort()).toEqual([0, 8_000]);
      const chosen = await ok(reserve(tx, { productSizeIds: [cheap.sizeId, dear.sizeId], promo: { code: c.code, targetSourceId: cheap.sizeId } }));
      expect(chosen.totalFcfa).toBe(116_000);
      expect((await findPromoById(tx, c.id))?.uses).toBe(2);
    });
  });

  it("refuse sans rien écrire : inconnu, désactivé, expiré, produit non concerné, plafond atteint", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx);
      const other = await seedProduct(tx);
      const before = await orderCount(tx);
      const expired = await makeCode(tx, actorId, { startsAt: new Date(Date.now() - 7_200_000), endsAt: new Date(Date.now() - 3_600_000) });
      const stopped = await makeCode(tx, actorId);
      await stopPromoCode(tx, actorId, stopped.id);
      const elsewhere = await makeCode(tx, actorId, { productIds: [other.productId] });
      for (const code of ["NEXISTEPAS", expired.code, stopped.code, elsewhere.code]) {
        expect(await reserve(tx, { productSizeIds: [p.sizeId], promo: { code, targetSourceId: null } })).toMatchObject({ ok: false, reason: "promo_refused" });
      }
      expect(await orderCount(tx)).toBe(before);
      const once = await makeCode(tx, actorId, { maxUses: 1 });
      await ok(reserve(tx, { productSizeIds: [p.sizeId], promo: { code: once.code, targetSourceId: null } }));
      expect(await reserve(tx, { productSizeIds: [p.sizeId], promo: { code: once.code, targetSourceId: null } })).toMatchObject({ ok: false, message: expect.stringContaining("maximum") });
    });
  });

  it("une utilisation par numéro ; elle revient quand la réservation expire", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx);
      const c = await makeCode(tx, actorId, { maxUses: 1 });
      const n = phone();
      const first = await ok(reserve(tx, { phoneE164: n, productSizeIds: [p.sizeId], promo: { code: c.code, targetSourceId: null } }));
      expect((await findPromoById(tx, c.id))?.uses).toBe(1);
      await expire(tx, first.orderId);
      expect((await findPromoById(tx, c.id))?.uses).toBe(0); // ne compte plus dès son heure
      // le même numéro peut recommencer : l'ancienne commande est interrompue, son utilisation rendue
      expect((await reserve(tx, { phoneE164: n, productSizeIds: [p.sizeId], promo: { code: c.code, targetSourceId: null } })).ok).toBe(true);
    });
  });

  it("le même numéro ne réutilise pas un code payé, sauf code multi-usage", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx);
      const single = await makeCode(tx, actorId);
      const multi = await makeCode(tx, actorId, { oneUsePerPhone: false });
      const n = phone();
      const r = await ok(reserve(tx, { phoneE164: n, productSizeIds: [p.sizeId], promo: { code: single.code, targetSourceId: null } }));
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      expect(await reserve(tx, { phoneE164: n, productSizeIds: [p.sizeId], promo: { code: single.code, targetSourceId: null } })).toMatchObject({ ok: false, message: expect.stringContaining("déjà") });
      const m = phone();
      await ok(reserve(tx, { phoneE164: m, productSizeIds: [p.sizeId], promo: { code: multi.code, targetSourceId: null } }));
      expect((await reserve(tx, { phoneE164: m, productSizeIds: [p.sizeId], promo: { code: multi.code, targetSourceId: null } })).ok).toBe(true);
    });
  });

  it("paiement : utilisation consommée, journal au prix remisé, liste et détail", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx, 60_000);
      const c = await makeCode(tx, actorId, { type: "fixed", value: 5_000 });
      const r = await ok(reserve(tx, { productSizeIds: [p.sizeId], promo: { code: c.code, targetSourceId: null } }));
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      const [use] = await tx.select().from(promoRedemptions).where(eq(promoRedemptions.orderId, r.orderId));
      expect(use).toMatchObject({ state: "consumed", discountFcfa: 5_000 });
      const [entry] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(entry).toMatchObject({ revenueDeltaFcfa: 55_000, profitDeltaFcfa: 25_000 });
      expect((await listPromoCodes(tx, new Date())).find((x) => x.id === c.id)).toMatchObject({ uses: 1, grantedFcfa: 5_000, status: "active" });
      expect((await listPromoUses(tx, c.id))[0]).toMatchObject({ reference: r.reference, discountFcfa: 5_000, state: "consumed" });
    });
  });

  it("annulation après paiement : utilisation toujours consommée, remise retirée des totaux", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx, 60_000);
      const c = await makeCode(tx, actorId, { type: "fixed", value: 5_000 });
      const n = phone();
      const before = await getPromoMonthStats(tx, new Date());
      const r = await ok(reserve(tx, { phoneE164: n, productSizeIds: [p.sizeId], promo: { code: c.code, targetSourceId: null } }));
      expect(await getPromoMonthStats(tx, new Date())).toEqual({ uses: before.uses + 1, reserved: before.reserved + 1, grantedFcfa: before.grantedFcfa });
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      expect(await getPromoMonthStats(tx, new Date())).toEqual({ uses: before.uses + 1, reserved: before.reserved, grantedFcfa: before.grantedFcfa + 5_000 });
      expect(await cancelAfterPaymentInTx(tx, { orderId: r.orderId, actorId, reason: "customer", note: "", refundFcfa: 55_000, recoveredItemIds: [] })).toEqual({ ok: true });
      expect(await getPromoMonthStats(tx, new Date())).toEqual({ uses: before.uses + 1, reserved: before.reserved, grantedFcfa: before.grantedFcfa });
      expect((await listPromoCodes(tx, new Date())).find((x) => x.id === c.id)).toMatchObject({ uses: 1, grantedFcfa: 0 });
      expect((await listPromoUses(tx, c.id))[0]).toMatchObject({ state: "consumed", cancelled: true });
      expect(await reserve(tx, { phoneE164: n, productSizeIds: [p.sizeId], promo: { code: c.code, targetSourceId: null } })).toMatchObject({ ok: false });
    });
  });

  it("réservation expirée : affichée « rendue » sans attendre l'enregistrement de l'interruption", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx);
      const c = await makeCode(tx, actorId);
      const r = await ok(reserve(tx, { productSizeIds: [p.sizeId], promo: { code: c.code, targetSourceId: null } }));
      expect((await listPromoUses(tx, c.id))[0]).toMatchObject({ state: "reserved", cancelled: false });
      await expire(tx, r.orderId);
      expect((await listPromoUses(tx, c.id))[0]).toMatchObject({ state: "released" });
      expect((await findPromoById(tx, c.id))?.uses).toBe(0);
    });
  });

  it("libérer la paire remisée rend l'utilisation et recalcule le total", async () => {
    await inRollback(async (tx, actorId) => {
      const cheap = await seedProduct(tx, 40_000);
      const dear = await seedProduct(tx, 80_000);
      const c = await makeCode(tx, actorId);
      const r = await ok(reserve(tx, { productSizeIds: [cheap.sizeId, dear.sizeId], promo: { code: c.code, targetSourceId: null } }));
      const target = (await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId))).find((i) => i.discountFcfa > 0)!;
      await releaseItemInTx(tx, { orderId: r.orderId, itemId: target.id, actorId });
      expect((await findPromoById(tx, c.id))?.uses).toBe(0);
      const [o] = await tx.select().from(orders).where(eq(orders.id, r.orderId));
      expect(o).toMatchObject({ discountFcfa: 0, totalFcfa: 40_000 });
    });
  });

  it("échange : la remise suit la nouvelle paire, le total, le journal et l'utilisation du code aussi", async () => {
    await inRollback(async (tx, actorId) => {
      const a = await seedProduct(tx, 60_000);
      const b = await seedProduct(tx, 80_000);
      const c = await makeCode(tx, actorId, { type: "percent", value: 10 });
      const r = await ok(reserve(tx, { productSizeIds: [a.sizeId], promo: { code: c.code, targetSourceId: null } }));
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      const [old] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      // payé 54 000 ; nouvelle paire 80 000 − 10 % = 72 000 : reste à payer 18 000
      expect(await exchangeItemInTx(tx, { orderId: r.orderId, actorId, itemId: old.id, newProductSizeId: b.sizeId })).toMatchObject({ ok: true, diffFcfa: 18_000 });
      const [o] = await tx.select().from(orders).where(eq(orders.id, r.orderId));
      expect(o).toMatchObject({ subtotalFcfa: 80_000, discountFcfa: 8_000, totalFcfa: 72_000 });
      const next = (await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId))).find((i) => i.state === "sold")!;
      expect(next).toMatchObject({ unitPriceFcfa: 80_000, discountFcfa: 8_000 });
      const [use] = await tx.select().from(promoRedemptions).where(eq(promoRedemptions.orderId, r.orderId));
      expect(use).toMatchObject({ orderItemId: next.id, discountFcfa: 8_000, state: "consumed" });
      expect((await getOrderDetail(tx, r.orderId))?.promo).toMatchObject({ itemId: next.id, code: c.code });
      const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(entries.reduce((n, e) => n + e.revenueDeltaFcfa, 0)).toBe(72_000);
      expect(entries.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(42_000); // 72 000 − revient 30 000
      // second échange : la remise suit encore ; annulation bornée au total réellement payé
      expect(await exchangeItemInTx(tx, { orderId: r.orderId, actorId, itemId: next.id, newProductSizeId: a.sizeId })).toMatchObject({ ok: true, diffFcfa: -18_000 });
      expect(await cancelAfterPaymentInTx(tx, { orderId: r.orderId, actorId, reason: "customer", note: "", refundFcfa: 54_001, recoveredItemIds: [] })).toMatchObject({ ok: false });
    });
  });

  it("échange vers un modèle que le code ne vise pas : aucune remise, utilisation rendue et réutilisable", async () => {
    await inRollback(async (tx, actorId) => {
      const a = await seedProduct(tx, 60_000);
      const b = await seedProduct(tx, 80_000);
      const c = await makeCode(tx, actorId, { type: "percent", value: 10, maxUses: 1, productIds: [a.productId] });
      const n = phone();
      const r = await ok(reserve(tx, { phoneE164: n, productSizeIds: [a.sizeId], promo: { code: c.code, targetSourceId: null } }));
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      const [old] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      // payé 54 000 ; nouvelle paire au plein tarif 80 000 : reste à payer 26 000
      expect(await exchangeItemInTx(tx, { orderId: r.orderId, actorId, itemId: old.id, newProductSizeId: b.sizeId })).toMatchObject({ ok: true, diffFcfa: 26_000 });
      const [o] = await tx.select().from(orders).where(eq(orders.id, r.orderId));
      expect(o).toMatchObject({ subtotalFcfa: 80_000, discountFcfa: 0, totalFcfa: 80_000 });
      const [use] = await tx.select().from(promoRedemptions).where(eq(promoRedemptions.orderId, r.orderId));
      expect(use.state).toBe("released");
      expect((await findPromoById(tx, c.id))?.uses).toBe(0);
      expect((await getOrderDetail(tx, r.orderId))?.promo).toBeNull();
      // le même numéro s'en resert pour un prochain achat, malgré « une utilisation par numéro » et un plafond de 1
      const again = await ok(reserve(tx, { phoneE164: n, productSizeIds: [a.sizeId], promo: { code: c.code, targetSourceId: null } }));
      expect(again.totalFcfa).toBe(54_000);
    });
  });

  it("précommande : refusé sans la double autorisation, accepté avec", async () => {
    await inRollback(async (tx, actorId) => {
      const p = await seedProduct(tx);
      const campaign = async (allowPromo: boolean) => {
        const r = await createCampaign(tx, actorId, { name: `Drop ${randomUUID().slice(0, 6)}`, startsAt: new Date(Date.now() - 3_600_000), endsAt: new Date(Date.now() + 86_400_000), terms: "", fees: [], allowPromo, newModels: [], products: [{ productId: p.productId, priceFcfa: 50_000, purchasePriceFcfa: 30_000, quotas: [{ sizeX10: 420, quota: 5 }] }] });
        if (!r.ok) throw new Error("campagne");
        await setCampaignStatus(tx, actorId, r.id, "active");
        return (await getCampaignQuotas(tx, r.id))[0].quotaId;
      };
      const closedQuota = await campaign(false);
      const openQuota = await campaign(true);
      const plain = await makeCode(tx, actorId);
      const special = await makeCode(tx, actorId, { allowOnPreorder: true });
      expect(await reserve(tx, { quotaIds: [openQuota], promo: { code: plain.code, targetSourceId: null } })).toMatchObject({ ok: false, reason: "promo_refused" });
      expect(await reserve(tx, { quotaIds: [closedQuota], promo: { code: special.code, targetSourceId: null } })).toMatchObject({ ok: false, reason: "promo_refused" });
      const r = await ok(reserve(tx, { quotaIds: [openQuota], promo: { code: special.code, targetSourceId: null } }));
      expect(r.totalFcfa).toBe(45_000);
    });
  });

  it("panier : applique le code, retient la paire choisie", async () => {
    await inRollback(async (tx, actorId) => {
      const cheap = await seedProduct(tx, 40_000);
      const dear = await seedProduct(tx, 80_000);
      const c = await makeCode(tx, actorId);
      const token = `t-${randomUUID()}`;
      const add = (id: string) => addToCartInTx(tx, { tokenHash: token, newTokenHash: async () => token, productSizeId: id });
      await addToCartInTx(tx, { tokenHash: null, newTokenHash: async () => token, productSizeId: cheap.sizeId });
      await add(dear.sizeId);
      expect(await applyCartPromoInTx(tx, token, "  inconnu ", new Date())).toMatchObject({ ok: false });
      expect(await applyCartPromoInTx(tx, token, c.code.toLowerCase(), new Date())).toEqual({ ok: true, code: c.code });
      const lines = await getCartLines(token, tx);
      expect((await getCartPromo(token, tx))?.wantedItemId).toBe(lines.find((l) => l.priceFcfa === 80_000)!.itemId);
      const cheapLine = lines.find((l) => l.priceFcfa === 40_000)!;
      await chooseCartPromoItem(token, cheapLine.itemId, tx);
      expect((await getCartPromo(token, tx))?.wantedItemId).toBe(cheapLine.itemId);
    });
  });
});
