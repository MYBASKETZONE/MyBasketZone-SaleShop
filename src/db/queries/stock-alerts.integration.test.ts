// @vitest-environment node
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { exchangeItemInTx, validatePaymentInTx } from "@/db/queries/order-actions";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { brands, categories, productSizes, products } from "@/db/schema";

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

async function seedSize(tx: TxClient, stock: number) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx.insert(products).values({ slug: `a-${tag}`, name: `Alerte ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 50_000, purchasePriceFcfa: 30_000, isHidden: false }).returning({ id: products.id });
  const [size] = await tx.insert(productSizes).values({ productId: p.id, sizeX10: 420, stock }).returning({ id: productSizes.id });
  return size.id;
}

const reserve = async (tx: TxClient, productSizeIds: string[]) => {
  const r = await reserveOrderInTx(tx, { phoneE164: `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, firstName: "Afi", lastName: "Kpodo", deviceId: randomUUID(), productSizeIds });
  if (!r.ok) throw new Error(`échec : ${r.reason}`);
  return r;
};
const expire = (tx: TxClient, orderId: string) => tx.execute(sql`UPDATE orders SET reserved_at = clock_timestamp() - interval '13 hours', expires_at = clock_timestamp() - interval '1 hour' WHERE id = ${orderId}`);

// Seuil lu dans les Paramètres de la base : fixé à 2 le temps de chaque test (transaction annulée).
const threshold2 = (tx: TxClient) => tx.execute(sql`UPDATE settings SET low_stock_threshold = 2`);

describe("alertes de stock (transaction annulée)", () => {
  it("commande : alerte au passage sous le seuil et à la rupture, pas entre les deux ; paiement à l'heure : rien", async () => {
    await inRollback(async (tx, actorId) => {
      await threshold2(tx);
      const size = await seedSize(tx, 3);
      const first = await reserve(tx, [size]);
      expect(first.stockAlerts).toMatchObject([{ sizeId: size, before: 3, after: 2 }]);
      expect((await validatePaymentInTx(tx, { orderId: first.orderId, actorId })) as object).toMatchObject({ ok: true, stockAlerts: [] });
      expect((await reserve(tx, [size])).stockAlerts).toEqual([]);
      expect((await reserve(tx, [size])).stockAlerts).toMatchObject([{ before: 1, after: 0 }]);
    });
  });

  it("paiement après expiration : la paire redevenue libre est reprise, l'alerte repart", async () => {
    await inRollback(async (tx, actorId) => {
      await threshold2(tx);
      const size = await seedSize(tx, 3);
      const order = await reserve(tx, [size]);
      await expire(tx, order.orderId);
      expect((await validatePaymentInTx(tx, { orderId: order.orderId, actorId })) as object).toMatchObject({ ok: true, stockAlerts: [{ before: 3, after: 2 }] });
    });
  });

  it("échange : alerte sur la pointure qui sort", async () => {
    await inRollback(async (tx, actorId) => {
      await threshold2(tx);
      const [from, to] = [await seedSize(tx, 9), await seedSize(tx, 1)];
      const order = await reserve(tx, [from]);
      await validatePaymentInTx(tx, { orderId: order.orderId, actorId });
      const [item] = (await tx.execute<{ id: string }>(sql`SELECT id FROM order_items WHERE order_id = ${order.orderId}`)).rows;
      expect((await exchangeItemInTx(tx, { orderId: order.orderId, actorId, itemId: item.id, newProductSizeId: to })) as object).toMatchObject({ ok: true, stockAlerts: [{ sizeId: to, before: 1, after: 0 }] });
    });
  });
});
