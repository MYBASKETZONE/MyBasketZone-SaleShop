/** Campagnes de précommande, contre la base Neon de .env.local, dans une transaction ANNULÉE (rien n'est écrit). */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { handOverInTx, markArrivedInTx, markDeliveredInTx, orderFromSupplierInTx } from "@/db/queries/order-actions";
import { getOrderDetail } from "@/db/queries/orders-admin";
import { createCampaign, getCampaignDetail, getBuyList, getCampaignQuotas, getPreorderProductIds, listCampaigns, listPublicCampaigns, setCampaignStatus } from "@/db/queries/preorders";
import { auditLog, brands, categories, customers, orderItems, orders, preorderCampaigns, products } from "@/db/schema";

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

async function seedProduct(tx: TxClient, name: string) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx
    .insert(products)
    .values({ slug: `p-${tag}`, name: `${name} ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 120_000, purchasePriceFcfa: 70_000, isHidden: true })
    .returning({ id: products.id });
  return p.id;
}

const draft = (productId: string, over: Partial<Parameters<typeof createCampaign>[2]> = {}) => ({
  name: `Drop ${randomUUID().slice(0, 6)}`,
  startsAt: new Date("2026-12-10T08:00:00Z"),
  endsAt: new Date("2026-12-14T20:00:00Z"),
  terms: "",
  fees: [],
  allowPromo: false,
  newModels: [],
  products: [{ productId, priceFcfa: 95_000, purchasePriceFcfa: 60_000, quotas: [{ sizeX10: 420, quota: 4 }, { sizeX10: 425, quota: 2 }] }],
  ...over,
});

/** Une commande avec des paires sur des quotas, dans l'état demandé. */
async function orderOnQuota(tx: TxClient, productId: string, quotaId: string, opts: { state: "reserved" | "sold"; status: "pending_payment" | "paid"; expiresInHours: number; n: number }) {
  const [customer] = await tx.insert(customers).values({ phoneE164: `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` }).returning({ id: customers.id });
  const now = Date.now();
  const [o] = await tx
    .insert(orders)
    .values({
      reference: `MBZ-${randomUUID().slice(0, 8)}`,
      trackingToken: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "").slice(0, 11),
      customerId: customer.id,
      firstName: "Afi",
      lastName: "K",
      deviceId: randomUUID(),
      status: opts.status,
      paidAt: opts.status === "paid" ? new Date(now) : null,
      reservedAt: new Date(Math.min(now, now + opts.expiresInHours * 3_600_000) - 3_600_000),
      expiresAt: new Date(now + opts.expiresInHours * 3_600_000),
      subtotalFcfa: 95_000 * opts.n,
      totalFcfa: 95_000 * opts.n,
    })
    .returning({ id: orders.id });
  for (let i = 0; i < opts.n; i++) {
    await tx.insert(orderItems).values({ orderId: o.id, productId, quotaId, productName: "Test", sizeX10: 420, unitPriceFcfa: 95_000, unitCostFcfa: 60_000, state: opts.state });
  }
  return o.id;
}

describe("campagnes de précommande", () => {
  it("crée un brouillon avec ses modèles et quotas, et garde l'auteur au journal", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Jordan 4");
      const r = await createCampaign(tx, actorId, draft(productId, { name: "Drop Jordan · janvier" }));
      expect(r).toMatchObject({ ok: true, slug: expect.stringMatching(/^drop-jordan-janvier/) });
      if (!r.ok) return;
      const [c] = await tx.select().from(preorderCampaigns).where(eq(preorderCampaigns.id, r.id));
      expect(c).toMatchObject({ status: "draft", createdBy: actorId });
      const quotas = await getCampaignQuotas(tx, r.id);
      expect(quotas.map((q) => [q.sizeX10, q.quota, q.reserved, q.paid, q.remaining])).toEqual([[420, 4, 0, 0, 4], [425, 2, 0, 0, 2]]);
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.entityId, r.id));
      expect(entry).toMatchObject({ action: "campaign.create", actorId });
    });
  });

  it("enregistre les frais et l'option promo, et un nouveau modèle devient une fiche masquée, sans stock, avec sa catégorie", async () => {
    await inRollback(async (tx, actorId) => {
      const tag = randomUUID().slice(0, 8);
      const [brand] = await tx.insert(brands).values({ name: `NM ${tag}` }).returning({ id: brands.id });
      const [category] = await tx.insert(categories).values({ name: `NC ${tag}` }).returning({ id: categories.id });
      const r = await createCampaign(
        tx,
        actorId,
        draft("new:a", {
          fees: [{ label: "Transport", amountFcfa: 3000 }],
          allowPromo: true,
          newModels: [{ key: "a", name: `1906R ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 90_000, purchasePriceFcfa: 55_000, photos: [{ url: "https://res.cloudinary.com/demo/image/upload/v1/mybasketzone/products/a.jpg", publicId: "mybasketzone/products/a", label: "Profil" }] }],
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const detail = await getCampaignDetail(tx, r.id, new Date("2026-12-12T10:00:00Z"));
      expect(detail).toMatchObject({ allowPromo: true, fees: [{ label: "Transport", amountFcfa: 3000 }], status: "draft" });
      const productId = detail!.quotas[0].productId;
      const [p] = await tx.select().from(products).where(eq(products.id, productId));
      expect(p).toMatchObject({ isHidden: true, categoryId: category.id, brandId: brand.id, salePriceFcfa: 90_000, purchasePriceFcfa: 55_000, soldCount: 0 });
      const stock = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM product_sizes WHERE product_id = ${productId}`);
      expect(stock.rows[0].n).toBe(0);
      const img = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM product_images WHERE product_id = ${productId}`);
      expect(img.rows[0].n).toBe(1);
      expect(detail!.quotas.length).toBeGreaterThan(0);
    });
  });

  it("un nouveau modèle sans catégorie refuse toute la campagne, sans rien écrire", async () => {
    await inRollback(async (tx, actorId) => {
      const tag = randomUUID().slice(0, 8);
      const [brand] = await tx.insert(brands).values({ name: `NM ${tag}` }).returning({ id: brands.id });
      const r = await createCampaign(
        tx,
        actorId,
        draft("new:a", { newModels: [{ key: "a", name: "Sans catégorie", brandId: brand.id, categoryId: "", salePriceFcfa: 90_000, purchasePriceFcfa: 55_000 }] }),
      );
      expect(r).toMatchObject({ ok: false, reason: "invalid", details: ["new_model_invalid"] });
      const n = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM products WHERE name = 'Sans catégorie'`);
      expect(n.rows[0].n).toBe(0);
    });
  });

  it("refuse une campagne invalide ou un produit inconnu, sans rien écrire", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "530");
      expect(await createCampaign(tx, actorId, draft(productId, { name: " " }))).toMatchObject({ ok: false, reason: "invalid", details: ["name_required"] });
      expect(await createCampaign(tx, actorId, draft(randomUUID()))).toEqual({ ok: false, reason: "unknown_product" });
      await tx.update(products).set({ archivedAt: new Date() }).where(eq(products.id, productId));
      expect(await createCampaign(tx, actorId, draft(productId))).toEqual({ ok: false, reason: "unknown_product" });
    });
  });

  it("deux campagnes de même nom reçoivent des adresses différentes", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Samba");
      const a = await createCampaign(tx, actorId, draft(productId, { name: "Même nom" }));
      const b = await createCampaign(tx, actorId, draft(productId, { name: "Même nom" }));
      expect(a.ok && b.ok && a.slug !== b.slug).toBe(true);
    });
  });

  it("quotas en direct : réservée valide, réservée expirée (ne compte plus), payée", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Dunk");
      const r = await createCampaign(tx, actorId, draft(productId));
      if (!r.ok) throw new Error("création");
      const q420 = (await getCampaignQuotas(tx, r.id)).find((q) => q.sizeX10 === 420)!;
      await orderOnQuota(tx, productId, q420.quotaId, { state: "reserved", status: "pending_payment", expiresInHours: 5, n: 1 });
      await orderOnQuota(tx, productId, q420.quotaId, { state: "reserved", status: "pending_payment", expiresInHours: -1, n: 1 }); // expirée : ne compte plus
      await orderOnQuota(tx, productId, q420.quotaId, { state: "sold", status: "paid", expiresInHours: 1, n: 2 });
      const after = (await getCampaignQuotas(tx, r.id)).find((q) => q.sizeX10 === 420)!;
      expect(after).toMatchObject({ quota: 4, reserved: 1, paid: 2, remaining: 1 });
    });
  });

  it("la liste d'achat ne contient que les paires payées", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Quad");
      const r = await createCampaign(tx, actorId, draft(productId));
      if (!r.ok) throw new Error("création");
      const q420 = (await getCampaignQuotas(tx, r.id)).find((q) => q.sizeX10 === 420)!;
      await orderOnQuota(tx, productId, q420.quotaId, { state: "reserved", status: "pending_payment", expiresInHours: 5, n: 2 });
      expect((await getBuyList(tx, r.id)).grand).toBe(0);
      await orderOnQuota(tx, productId, q420.quotaId, { state: "sold", status: "paid", expiresInHours: 1, n: 3 });
      const list = await getBuyList(tx, r.id);
      expect(list).toMatchObject({ sizes: [420], grand: 3, totals: { 420: 3 } });
    });
  });

  it("publication puis clôture, jamais de retour en arrière", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Timberland");
      const r = await createCampaign(tx, actorId, draft(productId));
      if (!r.ok) throw new Error("création");
      expect(await setCampaignStatus(tx, actorId, r.id, "closed")).toMatchObject({ ok: false, reason: "bad_transition" });
      expect(await setCampaignStatus(tx, actorId, r.id, "active")).toEqual({ ok: true });
      expect(await setCampaignStatus(tx, actorId, r.id, "active")).toMatchObject({ ok: false });
      expect(await setCampaignStatus(tx, actorId, r.id, "closed")).toEqual({ ok: true });
      expect(await setCampaignStatus(tx, actorId, r.id, "active")).toMatchObject({ ok: false });
      expect(await setCampaignStatus(tx, actorId, randomUUID(), "active")).toMatchObject({ ok: false, reason: "not_found" });
    });
  });

  it("côté client : ni brouillon dans la liste, ni étiquette « Précommande » hors d'une campagne ouverte", async () => {
    await inRollback(async (tx, actorId) => {
      const day = 86_400_000;
      const openModel = await seedProduct(tx, "Ouvert");
      const laterModel = await seedProduct(tx, "Plus tard");
      const draftModel = await seedProduct(tx, "Brouillon");
      const make = async (productId: string, startsInDays: number, publish: boolean) => {
        const r = await createCampaign(tx, actorId, draft(productId, { startsAt: new Date(Date.now() + startsInDays * day), endsAt: new Date(Date.now() + 30 * day), allowPromo: true }));
        if (!r.ok) throw new Error(r.reason);
        if (publish) await setCampaignStatus(tx, actorId, r.id, "active");
        return r.id;
      };
      const open = await make(openModel, -1, true);
      const later = await make(laterModel, 5, true);
      const hidden = await make(draftModel, -1, false);

      const listed = await listPublicCampaigns(tx, new Date());
      const mine = listed.filter((c) => [open, later, hidden].includes(c.id));
      expect(mine.map((c) => [c.id, c.phase]).sort()).toEqual([[open, "open"], [later, "upcoming"]].sort());
      expect(mine.find((c) => c.id === open)).toMatchObject({ allowPromo: true });

      const ids = await getPreorderProductIds(tx);
      expect([openModel, laterModel, draftModel].map((id) => ids.has(id))).toEqual([true, false, false]);
    });
  });

  it("la liste donne les totaux et la phase", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Campus");
      const r = await createCampaign(tx, actorId, draft(productId, { name: "Zéro liste" }));
      if (!r.ok) throw new Error("création");
      await setCampaignStatus(tx, actorId, r.id, "active");
      const q420 = (await getCampaignQuotas(tx, r.id)).find((q) => q.sizeX10 === 420)!;
      await orderOnQuota(tx, productId, q420.quotaId, { state: "sold", status: "paid", expiresInHours: 1, n: 2 });
      const mine = (await listCampaigns(tx, new Date("2026-12-12T10:00:00Z"))).find((c) => c.id === r.id)!;
      expect(mine).toMatchObject({ status: "active", phase: "open", models: 1, quota: 6, paid: 2, reserved: 0, remaining: 4, expectedRevenueFcfa: 190_000 });
      expect((await listCampaigns(tx, new Date("2026-12-20T10:00:00Z"))).find((c) => c.id === r.id)?.phase).toBe("ended");
    });
  });

  it("une précommande payée suit fournisseur → arrivée → livreur → livrée, sans raccourci", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx, "Rick Owens");
      const r = await createCampaign(tx, actorId, draft(productId));
      if (!r.ok) throw new Error("création");
      const q = (await getCampaignQuotas(tx, r.id)).find((x) => x.sizeX10 === 420)!;
      const orderId = await orderOnQuota(tx, productId, q.quotaId, { state: "sold", status: "paid", expiresInHours: 1, n: 1 });
      const step = { orderId, actorId };

      expect(await handOverInTx(tx, step)).toMatchObject({ ok: false }); // pas de raccourci vers le livreur
      expect(await markArrivedInTx(tx, step)).toMatchObject({ ok: false }); // l'arrivée suppose la commande fournisseur
      expect(await orderFromSupplierInTx(tx, step)).toEqual({ ok: true });
      expect(await orderFromSupplierInTx(tx, step)).toMatchObject({ ok: false }); // pas deux fois
      expect(await handOverInTx(tx, step)).toMatchObject({ ok: false });
      expect(await markArrivedInTx(tx, step)).toEqual({ ok: true });
      expect(await handOverInTx(tx, step)).toEqual({ ok: true });
      expect(await markDeliveredInTx(tx, step)).toEqual({ ok: true });

      const detail = await getOrderDetail(tx, orderId);
      expect(detail).toMatchObject({ status: "delivered", isPreorder: true });
      expect(detail?.supplierOrderedAt).not.toBeNull();
      expect(detail?.arrivedAt).not.toBeNull();
      expect(detail?.events.map((e) => e.type).sort()).toEqual(["arrived", "delivered", "handed_to_courier", "ordered_from_supplier"]);
    });
  });

  it("une vente en stock n'a pas d'étape fournisseur, une précommande ne s'envoie pas depuis « payée »", async () => {
    await inRollback(async (tx, actorId) => {
      const tag = randomUUID().slice(0, 8);
      const [brand] = await tx.insert(brands).values({ name: `B ${tag}` }).returning({ id: brands.id });
      const [category] = await tx.insert(categories).values({ name: `K ${tag}` }).returning({ id: categories.id });
      await tx.insert(products).values({ slug: `s-${tag}`, name: `Stock ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 50_000, purchasePriceFcfa: 30_000, isHidden: false });
      const [customer] = await tx.insert(customers).values({ phoneE164: `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` }).returning({ id: customers.id });
      const [o] = await tx
        .insert(orders)
        .values({ reference: `MBZ-${tag}`, trackingToken: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "").slice(0, 11), customerId: customer.id, firstName: "A", lastName: "B", deviceId: randomUUID(), status: "paid", paidAt: new Date(), reservedAt: new Date(Date.now() - 7_200_000), expiresAt: new Date(Date.now() - 3_600_000), subtotalFcfa: 50_000, totalFcfa: 50_000 })
        .returning({ id: orders.id });
      expect(await orderFromSupplierInTx(tx, { orderId: o.id, actorId })).toMatchObject({ ok: false });
      expect(await handOverInTx(tx, { orderId: o.id, actorId })).toEqual({ ok: true });
    });
  });
});
