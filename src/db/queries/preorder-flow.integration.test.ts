/**
 * Précommande de bout en bout (réservation contre quota, paiement, annulation, arrivage), contre la base Neon
 * de .env.local, dans des transactions ANNULÉES : rien n'est écrit.
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { addQuotaToCartInTx, getCartLines, removeCartItems } from "@/db/queries/cart";
import { cancelAfterPaymentInTx, handOverInTx, orderFromSupplierInTx, validatePaymentInTx } from "@/db/queries/order-actions";
import { getOrderDetail } from "@/db/queries/orders-admin";
import { getArrivalLines, markCampaignOrderedInTx, recordArrivalInTx } from "@/db/queries/preorder-arrival";
import { createCampaign, getCampaignQuotas, setCampaignStatus } from "@/db/queries/preorders";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { brands, categories, ledgerEntries, orderItems, productSizes, products, stockMovements } from "@/db/schema";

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

async function seedProduct(tx: TxClient, name = "Modèle") {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx
    .insert(products)
    .values({ slug: `p-${tag}`, name: `${name} ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 120_000, purchasePriceFcfa: 70_000, isHidden: false })
    .returning({ id: products.id });
  return p.id;
}

/** Campagne PUBLIÉE et ouverte maintenant (début dans le passé, fin dans `endsInHours`). */
async function openCampaign(tx: TxClient, actorId: string, opts: { productId: string; quotas: { sizeX10: number; quota: number }[]; endsInHours?: number; status?: "draft" | "active"; startsInHours?: number }) {
  const now = Date.now();
  const r = await createCampaign(tx, actorId, {
    name: `Drop ${randomUUID().slice(0, 6)}`,
    startsAt: new Date(now + (opts.startsInHours ?? -1) * 3_600_000),
    endsAt: new Date(now + (opts.endsInHours ?? 48) * 3_600_000),
    terms: "",
    fees: [{ label: "Transport", amountFcfa: 3000 }],
    allowPromo: false,
    newModels: [],
    products: [{ productId: opts.productId, priceFcfa: 95_000, purchasePriceFcfa: 60_000, quotas: opts.quotas }],
  });
  if (!r.ok) throw new Error("création");
  if ((opts.status ?? "active") === "active") await setCampaignStatus(tx, actorId, r.id, "active");
  const quotas = await getCampaignQuotas(tx, r.id);
  return { id: r.id, quotaOf: (size: number) => quotas.find((q) => q.sizeX10 === size)!.quotaId };
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const reserve = (tx: TxClient, quotaIds: string[], over: Partial<Parameters<typeof reserveOrderInTx>[1]> = {}) =>
  reserveOrderInTx(tx, { phoneE164: phone(), firstName: "Afi", lastName: "Kpodo", deviceId: randomUUID(), productSizeIds: [], quotaIds, ...over });
const ok = async (p: ReturnType<typeof reserve>) => {
  const r = await p;
  if (!r.ok) throw new Error(`échec inattendu : ${r.reason}`);
  return r;
};
const remaining = async (tx: TxClient, campaignId: string, size: number) => (await getCampaignQuotas(tx, campaignId)).find((q) => q.sizeX10 === size)!.remaining;

describe("réservation d'une paire de précommande", () => {
  it("réserve contre le quota, au prix de la campagne, avec le revient (achat + frais)", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 3 }] });
      const r = await ok(reserve(tx, [c.quotaOf(420), c.quotaOf(420)]));
      expect(r.totalFcfa).toBe(190_000);
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({ quotaId: c.quotaOf(420), productSizeId: null, unitPriceFcfa: 95_000, unitCostFcfa: 63_000, state: "reserved" });
      expect(await remaining(tx, c.id, 420)).toBe(1);
      const detail = await getOrderDetail(tx, r.orderId);
      expect(detail).toMatchObject({ isPreorder: true, status: "pending_payment" });
    });
  });

  it("jamais au-delà du quota, même sur deux commandes", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 2 }] });
      expect(await reserve(tx, [c.quotaOf(420), c.quotaOf(420), c.quotaOf(420)])).toMatchObject({ ok: false, reason: "unavailable", unavailableSizeIds: [c.quotaOf(420)] });
      expect((await reserve(tx, [c.quotaOf(420)])).ok).toBe(true);
      expect((await reserve(tx, [c.quotaOf(420)])).ok).toBe(true);
      expect(await reserve(tx, [c.quotaOf(420)])).toMatchObject({ ok: false, reason: "unavailable" });
      expect(await remaining(tx, c.id, 420)).toBe(0);
    });
  });

  it("une réservation expirée libère le quota dès son heure", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 1 }] });
      const first = await ok(reserve(tx, [c.quotaOf(420)]));
      expect(await reserve(tx, [c.quotaOf(420)])).toMatchObject({ ok: false });
      await tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${first.orderId}`);
      expect(await remaining(tx, c.id, 420)).toBe(1);
      expect((await reserve(tx, [c.quotaOf(420)])).ok).toBe(true);
    });
  });

  it("refuse une campagne en brouillon, à venir ou clôturée", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const draft = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }], status: "draft" });
      const soon = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }], startsInHours: 5 });
      const closed = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }] });
      await setCampaignStatus(tx, actorId, closed.id, "closed");
      for (const c of [draft, soon, closed]) expect(await reserve(tx, [c.quotaOf(420)])).toMatchObject({ ok: false, reason: "unavailable" });
    });
  });

  it("refuse le mélange avec le stock et le mélange de deux campagnes", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const a = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }] });
      const b = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }] });
      const [size] = await tx.insert(productSizes).values({ productId, sizeX10: 430, stock: 2 }).returning({ id: productSizes.id });
      expect(await reserve(tx, [a.quotaOf(420)], { productSizeIds: [size.id] })).toMatchObject({ ok: false, reason: "mixed_order" });
      expect(await reserve(tx, [a.quotaOf(420), b.quotaOf(420)])).toMatchObject({ ok: false, reason: "mixed_campaigns" });
    });
  });

  it("l'expiration ne dépasse jamais la fin de campagne + 12 h", async () => {
    await inRollback(async (tx, actorId) => {
      await tx.execute(sql`UPDATE settings SET reservation_hours = 48`);
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 2 }], endsInHours: 1 });
      const r = await ok(reserve(tx, [c.quotaOf(420)]));
      const hours = (r.expiresAt.getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(12.5);
      expect(hours).toBeLessThan(13.1); // fin dans 1 h + 12 h de grâce, pas 48 h
    });
  });

  it("les limites anti-abus comptent les paires de précommande", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 10 }] });
      const n = phone();
      await ok(reserve(tx, [c.quotaOf(420), c.quotaOf(420)], { phoneE164: n }));
      expect(await reserve(tx, [c.quotaOf(420), c.quotaOf(420)], { phoneE164: n })).toMatchObject({ ok: false, reason: "phone_limit" });
    });
  });
});

describe("paiement et annulation d'une précommande", () => {
  it("le paiement consomme le quota et inscrit la vente au journal (revient compris)", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 3 }] });
      const r = await ok(reserve(tx, [c.quotaOf(420)]));
      expect(await validatePaymentInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: true });
      const q = (await getCampaignQuotas(tx, c.id))[0];
      expect(q).toMatchObject({ paid: 1, reserved: 0, remaining: 2 });
      const [entry] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(entry).toMatchObject({ kind: "sale", revenueDeltaFcfa: 95_000, profitDeltaFcfa: 32_000 });
    });
  });

  it("paiement tardif : refusé si le quota a été repris entre-temps", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 1 }] });
      const first = await ok(reserve(tx, [c.quotaOf(420)]));
      await tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${first.orderId}`);
      const second = await ok(reserve(tx, [c.quotaOf(420)]));
      expect(await validatePaymentInTx(tx, { orderId: second.orderId, actorId })).toMatchObject({ ok: true });
      expect(await validatePaymentInTx(tx, { orderId: first.orderId, actorId })).toMatchObject({ ok: false });
    });
  });

  it("annulation avant la commande fournisseur : le revient revient toujours, le quota se libère, pas de stock", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const c = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }] });
      const r = await ok(reserve(tx, [c.quotaOf(420)]));
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      expect(await cancelAfterPaymentInTx(tx, { orderId: r.orderId, actorId, reason: "customer", note: "", refundFcfa: 95_000, recoveredItemIds: [] })).toEqual({ ok: true });
      const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(entries.reduce((n, e) => n + e.revenueDeltaFcfa, 0)).toBe(0);
      expect(entries.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(0); // rien n'a été acheté : aucune perte
      expect(await remaining(tx, c.id, 420)).toBe(2);
      expect(await tx.select().from(productSizes).where(eq(productSizes.productId, productId))).toHaveLength(0);
    });
  });

  it("annulation d'une paire déjà arrivée : récupérée → stock normal ; non récupérée → perte du revient, pas de stock", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const c = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 4 }] });
      const make = async () => {
        const r = await ok(reserve(tx, [c.quotaOf(420)]));
        await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
        await orderFromSupplierInTx(tx, { orderId: r.orderId, actorId });
        return r.orderId;
      };
      const a = await make();
      const b = await make();
      await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: 2 }] });

      const [itemA] = await tx.select().from(orderItems).where(eq(orderItems.orderId, a));
      expect(await cancelAfterPaymentInTx(tx, { orderId: a, actorId, reason: "customer", note: "", refundFcfa: 95_000, recoveredItemIds: [itemA.id] })).toEqual({ ok: true });
      const [size] = await tx.select().from(productSizes).where(eq(productSizes.productId, productId));
      expect(size).toMatchObject({ sizeX10: 420, stock: 1, sold: 0, offered: true });
      const [move] = await tx.select().from(stockMovements).where(eq(stockMovements.productSizeId, size.id));
      expect(move).toMatchObject({ delta: 1, reason: "arrival", actorId });
      const ea = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, a));
      expect(ea.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(0);

      expect(await cancelAfterPaymentInTx(tx, { orderId: b, actorId, reason: "customer", note: "", refundFcfa: 95_000, recoveredItemIds: [] })).toEqual({ ok: true });
      const eb = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, b));
      expect(eb.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(-63_000);
      expect((await tx.select().from(productSizes).where(eq(productSizes.productId, productId)))[0].stock).toBe(1); // inchangé
    });
  });
});

describe("arrivage d'une campagne", () => {
  async function paidOrders(tx: TxClient, actorId: string, c: { quotaOf: (s: number) => string }, specs: { sizes: number[] }[]) {
    const ids: string[] = [];
    for (const spec of specs) {
      const r = await ok(reserve(tx, spec.sizes.map((s) => c.quotaOf(s))));
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      await orderFromSupplierInTx(tx, { orderId: r.orderId, actorId });
      ids.push(r.orderId);
      // l'ordre d'ancienneté du paiement doit être strict d'une commande à l'autre
      await tx.execute(sql`UPDATE orders SET paid_at = paid_at - make_interval(secs => ${(specs.length - ids.length) * 60}) WHERE id = ${r.orderId}`);
    }
    return ids;
  }
  const status = async (tx: TxClient, id: string) => (await getOrderDetail(tx, id))!.status;

  it("arrivage complet : les commandes passent « Arrivée en boutique » et la liste d'attente se vide", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 4 }, { sizeX10: 430, quota: 4 }] });
      const [a, b] = await paidOrders(tx, actorId, c, [{ sizes: [420] }, { sizes: [420, 430] }]);
      const lines = await getArrivalLines(tx, c.id);
      expect(lines.map((l) => [l.sizeX10, l.expected])).toEqual([[420, 2], [430, 1]]);
      const r = await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: 2 }, { quotaId: c.quotaOf(430), count: 1 }] });
      expect(r).toMatchObject({ ok: true, report: { arrivedOrders: 2, waitingRefs: [] } });
      expect(await status(tx, a)).toBe("arrived");
      expect(await status(tx, b)).toBe("arrived");
      expect((await getArrivalLines(tx, c.id)).every((l) => l.expected === 0)).toBe(true);
      expect(await handOverInTx(tx, { orderId: a, actorId })).toEqual({ ok: true });
    });
  });

  it("arrivage partiel : les plus anciennement payées d'abord, les autres restent à contacter", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 5 }] });
      const [first, second, third] = await paidOrders(tx, actorId, c, [{ sizes: [420] }, { sizes: [420] }, { sizes: [420] }]);
      const r = await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: 2 }] });
      expect(r.ok && r.report.arrivedOrders).toBe(2);
      expect(await status(tx, first)).toBe("arrived");
      expect(await status(tx, second)).toBe("arrived");
      expect(await status(tx, third)).toBe("ordered_from_supplier");
      if (r.ok) {
        expect(r.report.lines[0]).toMatchObject({ kind: "missing", expected: 3, received: 2, missing: 1, surplus: 0 });
        expect(r.report.waitingRefs).toHaveLength(1);
      }
      // la paire manquante arrive plus tard : elle est servie, sans recompter les deux premières
      const later = await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: 1 }] });
      expect(later).toMatchObject({ ok: true, report: { arrivedOrders: 1, waitingRefs: [] } });
      expect(await status(tx, third)).toBe("arrived");
    });
  });

  it("une commande de deux paires n'arrive que quand les deux paires sont là", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 3 }, { sizeX10: 430, quota: 3 }] });
      const [order] = await paidOrders(tx, actorId, c, [{ sizes: [420, 430] }]);
      await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: 1 }] });
      expect(await status(tx, order)).toBe("ordered_from_supplier");
      await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(430), count: 1 }] });
      expect(await status(tx, order)).toBe("arrived");
    });
  });

  it("le surplus devient du stock normal au prix du catalogue, avec un mouvement d'arrivage", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const c = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 5 }] });
      await paidOrders(tx, actorId, c, [{ sizes: [420] }]);
      const r = await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: 4 }] });
      expect(r.ok && r.report.lines[0]).toMatchObject({ kind: "surplus", surplus: 3 });
      const [size] = await tx.select().from(productSizes).where(eq(productSizes.productId, productId));
      expect(size).toMatchObject({ sizeX10: 420, stock: 3, sold: 0, offered: true });
      const [p] = await tx.select().from(products).where(eq(products.id, productId));
      expect(p.salePriceFcfa).toBe(120_000); // prix du catalogue, pas celui de la campagne
      const moves = await tx.select().from(stockMovements).where(eq(stockMovements.productSizeId, size.id));
      expect(moves).toMatchObject([{ delta: 3, reason: "arrival", actorId }]);
    });
  });

  it("refuse une campagne en brouillon, une pointure étrangère ou une quantité négative", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const draft = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }], status: "draft" });
      expect(await recordArrivalInTx(tx, { campaignId: draft.id, actorId, received: [{ quotaId: draft.quotaOf(420), count: 1 }] })).toMatchObject({ ok: false });
      const c = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }] });
      expect(await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: draft.quotaOf(420), count: 1 }] })).toMatchObject({ ok: false });
      expect(await recordArrivalInTx(tx, { campaignId: c.id, actorId, received: [{ quotaId: c.quotaOf(420), count: -1 }] })).toMatchObject({ ok: false });
      expect(await recordArrivalInTx(tx, { campaignId: randomUUID(), actorId, received: [] })).toMatchObject({ ok: false });
    });
  });

  it("« Commande fournisseur passée » : seulement après la fin et la grâce, et seulement les commandes payées", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const open = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 4 }] });
      const paid = await ok(reserve(tx, [open.quotaOf(420)]));
      await validatePaymentInTx(tx, { orderId: paid.orderId, actorId });
      const waiting = await ok(reserve(tx, [open.quotaOf(420)]));
      expect(await markCampaignOrderedInTx(tx, { campaignId: open.id, actorId })).toMatchObject({ ok: false }); // encore ouverte
      // la campagne se termine il y a plus de 12 h
      await tx.execute(sql`UPDATE preorder_campaigns SET starts_at = clock_timestamp() - interval '3 days', ends_at = clock_timestamp() - interval '13 hours' WHERE id = ${open.id}`);
      expect(await markCampaignOrderedInTx(tx, { campaignId: open.id, actorId })).toEqual({ ok: true, orders: 1 });
      expect(await status(tx, paid.orderId)).toBe("ordered_from_supplier");
      expect(await status(tx, waiting.orderId)).toBe("pending_payment"); // jamais commandée : non payée
      expect(await markCampaignOrderedInTx(tx, { campaignId: open.id, actorId })).toEqual({ ok: true, orders: 0 }); // idempotent
      const draft = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 1 }], status: "draft" });
      expect(await markCampaignOrderedInTx(tx, { campaignId: draft.id, actorId })).toMatchObject({ ok: false });
    });
  });
});

describe("panier de précommande", () => {
  const hash = () => `t-${randomUUID()}`;
  const add = async (tx: TxClient, tokenHash: string | null, quotaId: string, newHash = async () => tokenHash ?? hash()) =>
    addQuotaToCartInTx(tx, { tokenHash, newTokenHash: newHash, quotaId });

  it("ajoute au panier, au prix de la campagne, avec le prix du catalogue barré et le quota restant", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 3 }] });
      const token = hash();
      expect(await add(tx, null, c.quotaOf(420), async () => token)).toEqual({ ok: true, count: 1 });
      const [line] = await getCartLines(token, tx);
      expect(line).toMatchObject({ quotaId: c.quotaOf(420), productSizeId: null, sourceId: c.quotaOf(420), priceFcfa: 95_000, regularPriceFcfa: 120_000, available: 3, withdrawn: false });
      expect(line.campaign).toMatchObject({ id: c.id });
    });
  });

  it("refuse hors quota, campagne fermée ou brouillon, et au-delà de 3 paires", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const c = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }, { sizeX10: 430, quota: 5 }] });
      const token = hash();
      expect((await add(tx, null, c.quotaOf(420), async () => token)).ok).toBe(true);
      expect((await add(tx, token, c.quotaOf(420))).ok).toBe(true);
      expect(await add(tx, token, c.quotaOf(420))).toMatchObject({ ok: false, reason: "not_enough_stock" }); // 3e paire d'un quota de 2
      expect((await add(tx, token, c.quotaOf(430))).ok).toBe(true); // 3 paires
      expect(await add(tx, token, c.quotaOf(430))).toMatchObject({ ok: false, reason: "cart_full" });
      const draft = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }], status: "draft" });
      expect(await add(tx, hash(), draft.quotaOf(420))).toMatchObject({ ok: false, reason: "invalid" });
      const closed = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 2 }] });
      await setCampaignStatus(tx, actorId, closed.id, "closed");
      expect(await add(tx, hash(), closed.quotaOf(420))).toMatchObject({ ok: false, reason: "campaign_closed" });
    });
  });

  it("une ligne dont la campagne vient d'être clôturée est signalée « retirée »", async () => {
    await inRollback(async (tx, actorId) => {
      const c = await openCampaign(tx, actorId, { productId: await seedProduct(tx), quotas: [{ sizeX10: 420, quota: 2 }] });
      const token = hash();
      await add(tx, null, c.quotaOf(420), async () => token);
      await setCampaignStatus(tx, actorId, c.id, "closed");
      expect((await getCartLines(token, tx))[0]).toMatchObject({ withdrawn: true });
    });
  });

  it("le lot commandé quitte le panier, le reste est conservé", async () => {
    await inRollback(async (tx, actorId) => {
      const productId = await seedProduct(tx);
      const c = await openCampaign(tx, actorId, { productId, quotas: [{ sizeX10: 420, quota: 3 }] });
      const [size] = await tx.insert(productSizes).values({ productId, sizeX10: 430, stock: 3 }).returning({ id: productSizes.id });
      const token = hash();
      await add(tx, null, c.quotaOf(420), async () => token);
      const { addToCartInTx } = await import("@/db/queries/cart");
      await addToCartInTx(tx, { tokenHash: token, newTokenHash: async () => token, productSizeId: size.id });
      const lines = await getCartLines(token, tx);
      expect(lines.map((l) => (l.quotaId ? "précommande" : "stock"))).toEqual(["précommande", "stock"]);
      // on commande la précommande : la réservation se fait contre le quota, puis seules ces lignes sortent du panier
      const pre = lines.filter((l) => l.quotaId);
      const r = await ok(reserve(tx, pre.map((l) => l.quotaId!)));
      await removeCartItems(tx, token, pre.map((l) => l.itemId));
      expect(r.totalFcfa).toBe(95_000);
      expect((await getCartLines(token, tx)).map((l) => l.productSizeId)).toEqual([size.id]);
      expect(await remaining(tx, c.id, 420)).toBe(2);
    });
  });
});
