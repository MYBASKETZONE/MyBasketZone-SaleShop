/**
 * Actions du personnel sur les commandes, contre la base Neon de .env.local.
 * Chaque test s'exécute dans une transaction ANNULÉE à la fin : rien n'est écrit.
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import {
  cancelAfterPaymentInTx,
  correctPhoneInTx,
  exchangeItemInTx,
  handOverInTx,
  markDeliveredInTx,
  releaseItemInTx,
  setContactVerifiedInTx,
  validatePaymentInTx,
} from "@/db/queries/order-actions";
import { getOrderDetail, listOrders } from "@/db/queries/orders-admin";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { brands, categories, ledgerEntries, orderEvents, orderExchanges, orderItems, orders, productSizes, products } from "@/db/schema";

class Rollback extends Error {}
async function inRollback(fn: (tx: TxClient, actorId: string) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      const [u] = (await tx.execute<{ id: string }>(sql`SELECT id FROM "user" LIMIT 1`)).rows;
      if (!u) throw new Error("Aucun compte du personnel : créez-en un (npm run admin:create).");
      await fn(tx, u.id);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

async function seed(tx: TxClient, opts: { sizes: number[]; stock: number; price?: number; cost?: number }) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `Marque ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `Cat ${tag}` }).returning({ id: categories.id });
  const [product] = await tx
    .insert(products)
    .values({ slug: `test-${tag}`, name: `Air Test ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: opts.price ?? 65_000, purchasePriceFcfa: opts.cost ?? 40_000, isHidden: false })
    .returning({ id: products.id });
  const sizeIds: string[] = [];
  for (const sizeX10 of opts.sizes) {
    const [row] = await tx.insert(productSizes).values({ productId: product.id, sizeX10, stock: opts.stock }).returning({ id: productSizes.id });
    sizeIds.push(row.id);
  }
  return { productId: product.id, sizeIds };
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
async function place(tx: TxClient, sizeIds: string[]) {
  const r = await reserveOrderInTx(tx, { phoneE164: phone(), firstName: "Afi", lastName: "Kpodo", deviceId: randomUUID(), productSizeIds: sizeIds });
  if (!r.ok) throw new Error(`échec inattendu : ${r.reason}`);
  return r;
}
const sizeRow = async (tx: TxClient, id: string) => (await tx.select().from(productSizes).where(eq(productSizes.id, id)))[0];
const orderRow = async (tx: TxClient, id: string) => (await tx.select().from(orders).where(eq(orders.id, id)))[0];

describe("paiement validé", () => {
  it("vend les paires, inscrit la vente au journal et l'événement", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420, 425], stock: 2, price: 65_000, cost: 44_000 });
      const r = await place(tx, s.sizeIds);
      expect(await validatePaymentInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: true });

      const o = await orderRow(tx, r.orderId);
      expect(o).toMatchObject({ status: "paid", paidBy: actorId });
      expect(o.paidAt).not.toBeNull();
      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(1);
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(items.every((i) => i.state === "sold")).toBe(true);
      const [p] = await tx.select().from(products).where(eq(products.id, s.productId));
      expect(p.soldCount).toBe(2);
      const ledger = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({ kind: "sale", revenueDeltaFcfa: 130_000, profitDeltaFcfa: 42_000, actorId });
      const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, r.orderId));
      expect(events.map((e) => e.type)).toEqual(["created", "paid"]);
    });
  });

  it("refuse un second paiement", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      expect(await validatePaymentInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: false });
      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(1);
      expect(await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId))).toHaveLength(1);
    });
  });

  it("paiement tardif : accepté si la paire est encore libre, refusé si un autre l'a prise", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      await tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${r.orderId}`);
      // Réservation expirée mais pas encore enregistrée « Interrompue » : la paire est libre, le paiement passe.
      expect(await validatePaymentInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: true, lateRevival: true });
      expect((await orderRow(tx, r.orderId)).status).toBe("paid");
    });
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const first = await place(tx, s.sizeIds);
      await tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${first.orderId}`);
      await place(tx, s.sizeIds); // un autre client prend la dernière paire
      const late = await validatePaymentInTx(tx, { orderId: first.orderId, actorId });
      expect(late).toMatchObject({ ok: false });
      expect((await orderRow(tx, first.orderId)).status).toBe("pending_payment");
      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(0);
    });
  });

  it("une commande interrompue par expiration peut être payée si les paires sont libres", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      await tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${r.orderId}`);
      await tx.execute(sql`UPDATE orders SET status = 'interrupted', interrupted_reason = 'expired', interrupted_at = expires_at WHERE id = ${r.orderId}`);
      await tx.execute(sql`UPDATE order_items SET state = 'released', released_at = now() WHERE order_id = ${r.orderId}`);
      expect(await validatePaymentInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: true });
      const o = await orderRow(tx, r.orderId);
      expect(o).toMatchObject({ status: "paid", interruptedReason: null });
      const [item] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(item).toMatchObject({ state: "sold", releasedAt: null });
    });
  });

  it("une libération manuelle ne se paie pas", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      const [item] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      await releaseItemInTx(tx, { orderId: r.orderId, itemId: item.id, actorId });
      expect(await validatePaymentInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: false });
    });
  });
});

describe("contact vérifié, numéro corrigé, libération", () => {
  it("bascule le badge et garde l'auteur", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      await setContactVerifiedInTx(tx, { orderId: r.orderId, actorId, verified: true });
      expect(await orderRow(tx, r.orderId)).toMatchObject({ contactVerifiedBy: actorId });
      await setContactVerifiedInTx(tx, { orderId: r.orderId, actorId, verified: false });
      expect(await orderRow(tx, r.orderId)).toMatchObject({ contactVerifiedAt: null, contactVerifiedBy: null });
    });
  });

  it("corrige le numéro et l'historique garde l'ancien", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      const next = phone();
      expect(await correctPhoneInTx(tx, { orderId: r.orderId, actorId, phoneE164: next })).toEqual({ ok: true });
      const ev = (await tx.select().from(orderEvents).where(eq(orderEvents.orderId, r.orderId))).find((e) => e.type === "phone_corrected");
      expect(ev?.data).toMatchObject({ to: next });
      expect(await correctPhoneInTx(tx, { orderId: r.orderId, actorId, phoneE164: "123" })).toMatchObject({ ok: false });
    });
  });

  it("libère une paire (montants recalculés), puis la dernière interrompt la commande", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420, 425], stock: 1, price: 65_000 });
      const r = await place(tx, s.sizeIds);
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(await releaseItemInTx(tx, { orderId: r.orderId, itemId: items[0].id, actorId })).toEqual({ ok: true });
      expect(await orderRow(tx, r.orderId)).toMatchObject({ status: "pending_payment", subtotalFcfa: 65_000, totalFcfa: 65_000 });
      expect(await releaseItemInTx(tx, { orderId: r.orderId, itemId: items[0].id, actorId })).toMatchObject({ ok: false });
      expect(await releaseItemInTx(tx, { orderId: r.orderId, itemId: items[1].id, actorId })).toEqual({ ok: true });
      expect(await orderRow(tx, r.orderId)).toMatchObject({ status: "interrupted", interruptedReason: "manual" });
    });
  });
});

describe("remise au livreur, livraison", () => {
  it("suit l'ordre des statuts", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1 });
      const r = await place(tx, s.sizeIds);
      expect(await handOverInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: false });
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      expect(await markDeliveredInTx(tx, { orderId: r.orderId, actorId })).toMatchObject({ ok: false });
      expect(await handOverInTx(tx, { orderId: r.orderId, actorId })).toEqual({ ok: true });
      expect(await markDeliveredInTx(tx, { orderId: r.orderId, actorId })).toEqual({ ok: true });
      expect(await orderRow(tx, r.orderId)).toMatchObject({ status: "delivered", deliveredBy: actorId });
    });
  });
});

describe("annulation après paiement", () => {
  const cancel = (orderId: string, actorId: string, over: Partial<Parameters<typeof cancelAfterPaymentInTx>[1]> = {}) =>
    ({ orderId, actorId, reason: "customer" as const, note: "", refundFcfa: 0, recoveredItemIds: [] as string[], ...over });

  it("paire récupérée : stock remis, bénéfice de la vente annulé", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1, price: 50_000, cost: 30_000 });
      const r = await place(tx, s.sizeIds);
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      const [item] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(await cancelAfterPaymentInTx(tx, cancel(r.orderId, actorId, { refundFcfa: 50_000, recoveredItemIds: [item.id] }))).toEqual({ ok: true });

      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(0);
      expect(await orderRow(tx, r.orderId)).toMatchObject({ status: "cancelled" });
      const [i] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
      expect(i.state).toBe("cancelled_returned");
      const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(entries.reduce((n, e) => n + e.revenueDeltaFcfa, 0)).toBe(0);
      expect(entries.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(0);
      expect(entries.map((e) => e.kind).sort()).toEqual(["refund", "sale"]);
    });
  });

  it("paire non récupérée : la perte égale le prix d'achat, le stock ne revient pas", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1, price: 50_000, cost: 30_000 });
      const r = await place(tx, s.sizeIds);
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      await cancelAfterPaymentInTx(tx, cancel(r.orderId, actorId, { refundFcfa: 50_000 }));
      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(1);
      const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, r.orderId));
      expect(entries.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(-30_000);
    });
  });

  it("refuse avant paiement, au-delà du total, ou deux fois", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420], stock: 1, price: 50_000 });
      const r = await place(tx, s.sizeIds);
      expect(await cancelAfterPaymentInTx(tx, cancel(r.orderId, actorId))).toMatchObject({ ok: false });
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
      expect(await cancelAfterPaymentInTx(tx, cancel(r.orderId, actorId, { refundFcfa: 50_001 }))).toMatchObject({ ok: false });
      expect(await cancelAfterPaymentInTx(tx, cancel(r.orderId, actorId, { refundFcfa: 10_000 }))).toEqual({ ok: true });
      expect(await cancelAfterPaymentInTx(tx, cancel(r.orderId, actorId, { refundFcfa: 10_000 }))).toMatchObject({ ok: false });
    });
  });
});

describe("échange", () => {
  const sums = async (tx: TxClient, orderId: string) => {
    const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, orderId));
    return { revenue: entries.reduce((n, e) => n + e.revenueDeltaFcfa, 0), profit: entries.reduce((n, e) => n + e.profitDeltaFcfa, 0), kinds: entries.map((e) => e.kind).sort() };
  };
  const soldCount = async (tx: TxClient, productId: string) => (await tx.select().from(products).where(eq(products.id, productId)))[0].soldCount;
  const paidOrder = async (tx: TxClient, actorId: string, sizeIds: string[]) => {
    const r = await place(tx, sizeIds);
    await validatePaymentInTx(tx, { orderId: r.orderId, actorId });
    const [item] = await tx.select().from(orderItems).where(eq(orderItems.orderId, r.orderId));
    return { ...r, item };
  };

  it("changement de pointure au même prix : le stock bouge, aucun écart, aucune écriture financière en plus", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420, 425], stock: 1, price: 50_000, cost: 30_000 });
      const o = await paidOrder(tx, actorId, [s.sizeIds[0]]);
      expect(await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: o.item.id, newProductSizeId: s.sizeIds[1] })).toMatchObject({ ok: true, diffFcfa: 0 });

      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(0);
      expect((await sizeRow(tx, s.sizeIds[1])).sold).toBe(1);
      expect(await soldCount(tx, s.productId)).toBe(1);
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, o.orderId));
      expect(items.map((i) => [i.sizeX10, i.state]).sort()).toEqual([[420, "exchanged"], [425, "sold"]]);
      expect(items.find((i) => i.state === "sold")?.replacesItemId).toBe(o.item.id);
      expect(await orderRow(tx, o.orderId)).toMatchObject({ status: "paid", totalFcfa: 50_000, subtotalFcfa: 50_000 });
      expect(await sums(tx, o.orderId)).toEqual({ revenue: 50_000, profit: 20_000, kinds: ["sale"] });
      const [ex] = await tx.select().from(orderExchanges).where(eq(orderExchanges.orderId, o.orderId));
      expect(ex).toMatchObject({ priceDiffFcfa: 0, createdBy: actorId, oldItemId: o.item.id });
      const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, o.orderId));
      expect(events.map((e) => e.type)).toContain("exchanged");
    });
  });

  it("modèle plus cher : le client paie l'écart, chiffre d'affaires et bénéfice suivent", async () => {
    await inRollback(async (tx, actorId) => {
      const a = await seed(tx, { sizes: [420], stock: 1, price: 50_000, cost: 30_000 });
      const b = await seed(tx, { sizes: [420], stock: 1, price: 65_000, cost: 40_000 });
      const o = await paidOrder(tx, actorId, a.sizeIds);
      expect(await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: o.item.id, newProductSizeId: b.sizeIds[0] })).toMatchObject({ ok: true, diffFcfa: 15_000 });

      expect((await sizeRow(tx, a.sizeIds[0])).sold).toBe(0);
      expect((await sizeRow(tx, b.sizeIds[0])).sold).toBe(1);
      expect(await soldCount(tx, a.productId)).toBe(0);
      expect(await soldCount(tx, b.productId)).toBe(1);
      expect(await orderRow(tx, o.orderId)).toMatchObject({ totalFcfa: 65_000, subtotalFcfa: 65_000, discountFcfa: 0 });
      // vente 50 000 (bénéfice 20 000) + ajustement 15 000 (bénéfice 5 000) = une vente de 65 000 au revient de 40 000
      expect(await sums(tx, o.orderId)).toEqual({ revenue: 65_000, profit: 25_000, kinds: ["exchange_adjustment", "sale"] });
      const detail = await getOrderDetail(tx, o.orderId);
      expect(detail).toMatchObject({ exchangeCount: 1, exchangeDiffFcfa: 15_000, totalFcfa: 65_000 });
      expect(detail?.items.map((i) => i.state).sort()).toEqual(["exchanged", "sold"]);
      expect((await listOrders(tx)).find((x) => x.id === o.orderId)?.pairs).toBe(1);
    });
  });

  it("modèle moins cher : écart négatif ; un remboursement ultérieur est borné par le NOUVEAU total", async () => {
    await inRollback(async (tx, actorId) => {
      const a = await seed(tx, { sizes: [420], stock: 1, price: 65_000, cost: 40_000 });
      const b = await seed(tx, { sizes: [420], stock: 1, price: 50_000, cost: 30_000 });
      const o = await paidOrder(tx, actorId, a.sizeIds);
      expect(await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: o.item.id, newProductSizeId: b.sizeIds[0] })).toMatchObject({ ok: true, diffFcfa: -15_000 });
      expect(await sums(tx, o.orderId)).toEqual({ revenue: 50_000, profit: 20_000, kinds: ["exchange_adjustment", "sale"] });
      expect(await orderRow(tx, o.orderId)).toMatchObject({ totalFcfa: 50_000 });

      const cancel = { orderId: o.orderId, actorId, reason: "customer" as const, note: "", recoveredItemIds: [] as string[] };
      expect(await cancelAfterPaymentInTx(tx, { ...cancel, refundFcfa: 50_001 })).toMatchObject({ ok: false });
      const [sold] = (await tx.select().from(orderItems).where(eq(orderItems.orderId, o.orderId))).filter((i) => i.state === "sold");
      expect(await cancelAfterPaymentInTx(tx, { ...cancel, refundFcfa: 50_000, recoveredItemIds: [sold.id] })).toEqual({ ok: true });
      // tout est rendu : chiffre d'affaires et bénéfice reviennent à zéro, la paire échangée aussi est remise en stock
      expect(await sums(tx, o.orderId)).toMatchObject({ revenue: 0, profit: 0 });
      expect((await sizeRow(tx, b.sizeIds[0])).sold).toBe(0);
      expect((await sizeRow(tx, a.sizeIds[0])).sold).toBe(0);
    });
  });

  it("une paire issue d'un échange peut être échangée à son tour", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420, 425, 430], stock: 1, price: 50_000 });
      const o = await paidOrder(tx, actorId, [s.sizeIds[0]]);
      await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: o.item.id, newProductSizeId: s.sizeIds[1] });
      const current = (await tx.select().from(orderItems).where(eq(orderItems.orderId, o.orderId))).find((i) => i.state === "sold")!;
      expect(await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: current.id, newProductSizeId: s.sizeIds[2] })).toMatchObject({ ok: true });
      expect((await Promise.all(s.sizeIds.map((id) => sizeRow(tx, id)))).map((r) => r.sold)).toEqual([0, 0, 1]);
      expect((await getOrderDetail(tx, o.orderId))?.exchangeCount).toBe(2);
    });
  });

  it("refuse : avant paiement, même pointure, pointure épuisée, paire déjà échangée, paire d'une autre commande", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420, 425, 430], stock: 1, price: 50_000 });
      const pending = await place(tx, [s.sizeIds[0]]);
      const [pendingItem] = await tx.select().from(orderItems).where(eq(orderItems.orderId, pending.orderId));
      expect(await exchangeItemInTx(tx, { orderId: pending.orderId, actorId, itemId: pendingItem.id, newProductSizeId: s.sizeIds[1] })).toMatchObject({ ok: false });
      await validatePaymentInTx(tx, { orderId: pending.orderId, actorId });

      expect(await exchangeItemInTx(tx, { orderId: pending.orderId, actorId, itemId: pendingItem.id, newProductSizeId: s.sizeIds[0] })).toMatchObject({ ok: false });

      // 425 : la dernière paire est réservée par un autre client → épuisée pour l'échange
      await place(tx, [s.sizeIds[1]]);
      expect(await exchangeItemInTx(tx, { orderId: pending.orderId, actorId, itemId: pendingItem.id, newProductSizeId: s.sizeIds[1] })).toMatchObject({ ok: false });
      expect((await sizeRow(tx, s.sizeIds[0])).sold).toBe(1);

      expect(await exchangeItemInTx(tx, { orderId: pending.orderId, actorId, itemId: pendingItem.id, newProductSizeId: s.sizeIds[2] })).toMatchObject({ ok: true });
      // la paire d'origine est désormais « échangée » : on ne peut pas la rendre une seconde fois
      expect(await exchangeItemInTx(tx, { orderId: pending.orderId, actorId, itemId: pendingItem.id, newProductSizeId: s.sizeIds[1] })).toMatchObject({ ok: false });

      const other = await place(tx, [s.sizeIds[0]]);
      const [otherItem] = await tx.select().from(orderItems).where(eq(orderItems.orderId, other.orderId));
      expect(await exchangeItemInTx(tx, { orderId: pending.orderId, actorId, itemId: otherItem.id, newProductSizeId: s.sizeIds[1] })).toMatchObject({ ok: false });
    });
  });

  it("refuse un produit masqué ou une pointure retirée de la vente", async () => {
    await inRollback(async (tx, actorId) => {
      const a = await seed(tx, { sizes: [420], stock: 1 });
      const b = await seed(tx, { sizes: [420, 425], stock: 2 });
      const o = await paidOrder(tx, actorId, a.sizeIds);
      await tx.update(productSizes).set({ offered: false }).where(eq(productSizes.id, b.sizeIds[1]));
      expect(await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: o.item.id, newProductSizeId: b.sizeIds[1] })).toMatchObject({ ok: false });
      await tx.update(products).set({ isHidden: true }).where(eq(products.id, b.productId));
      expect(await exchangeItemInTx(tx, { orderId: o.orderId, actorId, itemId: o.item.id, newProductSizeId: b.sizeIds[0] })).toMatchObject({ ok: false });
    });
  });
});

describe("lecture pour l'écran Commandes", () => {
  it("liste et détail d'une commande payée, avec historique chronologique", async () => {
    await inRollback(async (tx, actorId) => {
      const s = await seed(tx, { sizes: [420, 425], stock: 2, price: 65_000, cost: 44_000 });
      const r = await place(tx, s.sizeIds);
      await setContactVerifiedInTx(tx, { orderId: r.orderId, actorId, verified: true });
      await validatePaymentInTx(tx, { orderId: r.orderId, actorId });

      const list = await listOrders(tx);
      const row = list.find((o) => o.id === r.orderId);
      expect(row).toMatchObject({ reference: r.reference, status: "paid", pairs: 2, totalFcfa: 130_000, contactVerified: true, isPreorder: false });

      const detail = await getOrderDetail(tx, r.orderId);
      expect(detail).toMatchObject({ reference: r.reference, status: "paid", firstName: "Afi", totalFcfa: 130_000 });
      expect(detail?.items.map((i) => [i.sizeX10, i.unitCostFcfa, i.state])).toEqual([[420, 44_000, "sold"], [425, 44_000, "sold"]]);
      // Dans une seule transaction de test, les trois événements portent la même heure : on compare sans ordre.
      expect(detail?.events.map((e) => e.type).sort()).toEqual(["contact_verified", "created", "paid"]);
      expect(detail?.events.find((e) => e.type === "contact_verified")?.actorName).not.toBeNull();
      expect(detail?.cancellation).toBeNull();
      expect(await getOrderDetail(tx, "pas-un-uuid")).toBeNull();
      expect(await getOrderDetail(tx, randomUUID())).toBeNull();
    });
  });
});
