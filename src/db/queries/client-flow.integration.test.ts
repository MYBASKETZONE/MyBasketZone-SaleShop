/**
 * Parcours client (panier, suivi, réception) contre la base Neon de .env.local.
 * Chaque test s'exécute dans une transaction ANNULÉE à la fin : rien n'est écrit.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { addToCartInTx, getCartLines, setCartQuantityInTx } from "@/db/queries/cart";
import { confirmReceiptInTx } from "@/db/queries/order-delivery";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { getTrackedOrder } from "@/db/queries/tracking";
import { brands, categories, orderEvents, orders, productSizes, products } from "@/db/schema";

class Rollback extends Error {}

async function inRollback(fn: (tx: TxClient) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

async function seed(tx: TxClient, opts: { sizes: number[]; stock: number; hidden?: boolean }) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `Marque ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `Cat ${tag}` }).returning({ id: categories.id });
  const [product] = await tx
    .insert(products)
    .values({ slug: `test-${tag}`, name: `Air Test ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 65_000, purchasePriceFcfa: 40_000, isHidden: opts.hidden ?? false })
    .returning({ id: products.id });
  const sizeIds: string[] = [];
  for (const sizeX10 of opts.sizes) {
    const [row] = await tx.insert(productSizes).values({ productId: product.id, sizeX10, stock: opts.stock }).returning({ id: productSizes.id });
    sizeIds.push(row.id);
  }
  return { productId: product.id, sizeIds };
}

const hash = () => randomUUID().replace(/-/g, "");

describe("panier (transaction annulée)", () => {
  it("crée le panier au premier ajout, puis le réutilise ; 3 paires au maximum", async () => {
    await inRollback(async (tx) => {
      const s = await seed(tx, { sizes: [420, 425, 430, 435], stock: 5 });
      const token = hash();
      let created = 0;
      const newTokenHash = async () => {
        created++;
        return token;
      };
      const first = await addToCartInTx(tx, { tokenHash: null, newTokenHash, productSizeId: s.sizeIds[0] });
      expect(first).toEqual({ ok: true, count: 1 });
      expect(created).toBe(1);
      expect(await addToCartInTx(tx, { tokenHash: token, newTokenHash, productSizeId: s.sizeIds[1] })).toEqual({ ok: true, count: 2 });
      expect(await addToCartInTx(tx, { tokenHash: token, newTokenHash, productSizeId: s.sizeIds[2] })).toEqual({ ok: true, count: 3 });
      expect(await addToCartInTx(tx, { tokenHash: token, newTokenHash, productSizeId: s.sizeIds[3] })).toEqual({ ok: false, reason: "cart_full" });
      expect(created).toBe(1);

      const lines = await getCartLines(token, tx);
      expect(lines).toHaveLength(3);
      expect(lines[0]).toMatchObject({ sizeX10: 420, priceFcfa: 65_000, available: 5, withdrawn: false });
    });
  });

  it("refuse une pointure épuisée sans créer de panier", async () => {
    await inRollback(async (tx) => {
      const s = await seed(tx, { sizes: [420], stock: 0 });
      let created = 0;
      const result = await addToCartInTx(tx, { tokenHash: null, newTokenHash: async () => (created++, hash()), productSizeId: s.sizeIds[0] });
      expect(result).toEqual({ ok: false, reason: "size_unavailable" });
      expect(created).toBe(0);
    });
  });

  it("la même pointure ne dépasse pas le stock disponible", async () => {
    await inRollback(async (tx) => {
      const s = await seed(tx, { sizes: [420], stock: 2 });
      const token = hash();
      const newTokenHash = async () => token;
      expect(await addToCartInTx(tx, { tokenHash: null, newTokenHash, productSizeId: s.sizeIds[0] })).toMatchObject({ ok: true });
      expect(await addToCartInTx(tx, { tokenHash: token, newTokenHash, productSizeId: s.sizeIds[0] })).toMatchObject({ ok: true, count: 2 });
      expect(await addToCartInTx(tx, { tokenHash: token, newTokenHash, productSizeId: s.sizeIds[0] })).toEqual({ ok: false, reason: "not_enough_stock" });
    });
  });

  it("ignore un produit masqué ou une pointure inconnue", async () => {
    await inRollback(async (tx) => {
      const hidden = await seed(tx, { sizes: [420], stock: 3, hidden: true });
      const newTokenHash = async () => hash();
      expect(await addToCartInTx(tx, { tokenHash: null, newTokenHash, productSizeId: hidden.sizeIds[0] })).toEqual({ ok: false, reason: "invalid" });
      expect(await addToCartInTx(tx, { tokenHash: null, newTokenHash, productSizeId: randomUUID() })).toEqual({ ok: false, reason: "invalid" });
    });
  });

  it("une réservation d'un autre client réduit la disponibilité affichée dans le panier", async () => {
    await inRollback(async (tx) => {
      const s = await seed(tx, { sizes: [420], stock: 2 });
      const token = hash();
      await addToCartInTx(tx, { tokenHash: null, newTokenHash: async () => token, productSizeId: s.sizeIds[0] });
      const reserved = await reserveOrderInTx(tx, { phoneE164: "+2290123456789", firstName: "Ama", lastName: "Koffi", deviceId: randomUUID(), productSizeIds: [s.sizeIds[0]] });
      expect(reserved.ok).toBe(true);
      const [line] = await getCartLines(token, tx);
      expect(line.available).toBe(1);
    });
  });
});

describe("suivi et réception (transaction annulée)", () => {
  async function placeOrder(tx: TxClient) {
    const s = await seed(tx, { sizes: [420, 425], stock: 3 });
    const r = await reserveOrderInTx(tx, { phoneE164: "+2290123456747", firstName: "Afi", lastName: "Kpodo", deviceId: randomUUID(), productSizeIds: s.sizeIds });
    if (!r.ok) throw new Error(`échec inattendu : ${r.reason}`);
    return r;
  }

  it("retrouve la commande par son lien, avec ses paires et ses montants", async () => {
    await inRollback(async (tx) => {
      const r = await placeOrder(tx);
      const tracked = await getTrackedOrder(r.trackingToken, tx);
      expect(tracked).toMatchObject({ reference: r.reference, status: "pending_payment", firstName: "Afi", phoneE164: "+2290123456747", subtotalFcfa: 130_000, totalFcfa: 130_000 });
      expect(tracked?.items.map((i) => i.sizeX10)).toEqual([420, 425]);
      expect(tracked?.items[0]).toMatchObject({ unitPriceFcfa: 65_000, state: "reserved" });
    });
  });

  it("un lien inconnu ou mal formé ne renvoie rien", async () => {
    await inRollback(async (tx) => {
      expect(await getTrackedOrder("x".repeat(43), tx)).toBeNull();
      expect(await getTrackedOrder("court", tx)).toBeNull();
      expect(await getTrackedOrder("' OR 1=1 --".padEnd(43, "a"), tx)).toBeNull();
    });
  });

  it("« J'ai reçu ma commande » : seulement après la remise au livreur, une seule fois", async () => {
    await inRollback(async (tx) => {
      const r = await placeOrder(tx);
      expect(await confirmReceiptInTx(tx, r.trackingToken)).toEqual({ ok: false, reason: "not_handed" });
      expect(await confirmReceiptInTx(tx, "x".repeat(43))).toEqual({ ok: false, reason: "not_found" });

      await tx.update(orders).set({ status: "handed_to_courier", paidAt: new Date(), handedAt: new Date() }).where(eq(orders.id, r.orderId));
      expect(await confirmReceiptInTx(tx, r.trackingToken)).toEqual({ ok: true });
      expect(await confirmReceiptInTx(tx, r.trackingToken)).toEqual({ ok: false, reason: "not_handed" });

      const [o] = await tx.select().from(orders).where(eq(orders.id, r.orderId));
      expect(o.status).toBe("delivered");
      expect(o.deliveredAt).not.toBeNull();
      expect(o.deliveredBy).toBeNull();
      const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, r.orderId));
      expect(events.map((e) => e.type)).toEqual(["created", "delivered"]);
    });
  });
});

describe("quantité au panier", () => {
  it("ajoute plusieurs paires d'une même pointure en une fois, dans la limite du stock et de 3 paires", async () => {
    await inRollback(async (tx) => {
      const seeded = await seed(tx, { sizes: [420], stock: 2 });
      const productSizeId = seeded.sizeIds[0];
      const token = `q-${randomUUID()}`;
      const add = (quantity: number, tokenHash: string | null = token) => addToCartInTx(tx, { tokenHash, newTokenHash: async () => token, productSizeId, quantity });
      expect(await add(3, null)).toMatchObject({ ok: false, reason: "not_enough_stock" });
      expect(await add(2, null)).toEqual({ ok: true, count: 2 });
      expect(await add(1)).toMatchObject({ ok: false, reason: "not_enough_stock" });
      expect(await add(2)).toMatchObject({ ok: false, reason: "over_limit" });
      expect((await getCartLines(token, tx)).map((l) => l.sourceId)).toEqual([productSizeId, productSizeId]);
    });
  });

  it("fixe la quantité d'une ligne : monter, redescendre, rejouer, refuser au-delà du stock, retirer", async () => {
    await inRollback(async (tx) => {
      const seeded = await seed(tx, { sizes: [420, 430], stock: 2 });
      const [a, b] = seeded.sizeIds;
      const token = `q-${randomUUID()}`;
      const newTokenHash = async () => token;
      await addToCartInTx(tx, { tokenHash: null, newTokenHash, productSizeId: a });
      await addToCartInTx(tx, { tokenHash: token, newTokenHash, productSizeId: b });
      const set = (sourceId: string, quantity: number) => setCartQuantityInTx(tx, { tokenHash: token, sourceId, preorder: false, quantity });
      expect(await set(a, 2)).toEqual({ ok: true, count: 3 });
      expect(await set(a, 2)).toEqual({ ok: true, count: 3 });
      expect(await set(b, 2)).toMatchObject({ ok: false, reason: "cart_full" });
      expect(await set(a, 1)).toEqual({ ok: true, count: 2 });
      expect(await set(a, 3)).toMatchObject({ ok: false, reason: "over_limit" });
      expect(await set(a, 0)).toEqual({ ok: true, count: 1 });
      expect(await set(a, 1)).toEqual({ ok: false, reason: "invalid" });
      // Seule en cause désormais : la pointure n'a que 2 paires.
      expect(await set(b, 3)).toMatchObject({ ok: false, reason: "not_enough_stock" });
      expect((await getCartLines(token, tx)).map((l) => l.sourceId)).toEqual([b]);
    });
  });
});
