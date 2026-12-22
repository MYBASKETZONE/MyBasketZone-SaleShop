/** Chiffres du tableau de bord, contre la base Neon de .env.local, dans des transactions ANNULÉES : rien n'est écrit. */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { recordCorrectionInTx, recordOffplatformSaleInTx, voidOffplatformSaleInTx } from "@/db/queries/offplatform";
import { countOrdersByBucket, countPairs, getActivityFeed, getOperations, listLedgerRows } from "@/db/queries/stats";
import { brands, categories, costLines, productSizes, products } from "@/db/schema";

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

async function seedProduct(tx: TxClient, stock: number) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx.insert(products).values({ slug: `p-${tag}`, name: `Stat ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 65_000, purchasePriceFcfa: 40_000, isHidden: false }).returning({ id: products.id });
  await tx.insert(costLines).values({ productId: p.id, label: "Transport", amountFcfa: 2_500 });
  const [size] = await tx.insert(productSizes).values({ productId: p.id, sizeX10: 410, stock }).returning({ id: productSizes.id });
  return { productId: p.id, sizeId: size.id, name: `Stat ${tag}` };
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const window = () => ({ from: new Date(Date.now() - 3_600_000), to: new Date(Date.now() + 3_600_000) });

describe("chiffres du tableau de bord", () => {
  it("le journal financier et les paires comptent une vente hors plateforme, puis son annulation", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 5);
      const { from, to } = window();
      const before = await countPairs(tx, from, to);
      const rowsBefore = await listLedgerRows(tx, from, to);
      const sold = await recordOffplatformSaleInTx(tx, actorId, { channel: "whatsapp", productSizeId: sizeId, pricePaidFcfa: 65_000, phoneE164: phone(), fees: [] });
      if (!sold.ok) throw new Error("vente attendue");
      await recordCorrectionInTx(tx, actorId, { sign: "minus", scope: "profit", amountFcfa: 1_000, note: "Test" });

      expect(await countPairs(tx, from, to)).toEqual({ pairs: before.pairs + 1, offplatform: before.offplatform + 1 });
      const rows = await listLedgerRows(tx, from, to);
      expect(rows).toHaveLength(rowsBefore.length + 2);
      const revenue = (list: typeof rows) => list.reduce((n, r) => n + r.revenueFcfa, 0);
      const profit = (list: typeof rows) => list.reduce((n, r) => n + r.profitFcfa, 0);
      expect(revenue(rows) - revenue(rowsBefore)).toBe(65_000);
      expect(profit(rows) - profit(rowsBefore)).toBe(22_500 - 1_000);

      await voidOffplatformSaleInTx(tx, actorId, { saleId: sold.id, note: "Erreur" });
      expect(await countPairs(tx, from, to)).toEqual(before);
      expect(revenue(await listLedgerRows(tx, from, to)) - revenue(rowsBefore)).toBe(0);
    });
  });

  it("hors de la période, rien n'est compté", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 2);
      await recordOffplatformSaleInTx(tx, actorId, { channel: "shop", productSizeId: sizeId, pricePaidFcfa: 10_000, phoneE164: phone(), fees: [] });
      const old = { from: new Date("2020-01-01T00:00:00Z"), to: new Date("2020-01-02T00:00:00Z") };
      expect(await listLedgerRows(tx, old.from, old.to)).toEqual([]);
      expect((await countPairs(tx, old.from, old.to)).offplatform).toBe(0);
      expect((await countOrdersByBucket(tx, old.from, old.to)).total).toBe(0);
    });
  });

  it("le stock bas liste les pointures sous le seuil, en direct", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId, name } = await seedProduct(tx, 3);
      expect((await getOperations(tx)).lowStock.some((s) => s.sizeId === sizeId)).toBe(false); // 3 > seuil (2 par défaut)
      await recordOffplatformSaleInTx(tx, actorId, { channel: "shop", productSizeId: sizeId, pricePaidFcfa: 10_000, phoneE164: phone(), fees: [] });
      const low = (await getOperations(tx)).lowStock.find((s) => s.sizeId === sizeId);
      expect(low).toMatchObject({ productName: name, available: 2 });
    });
  });

  it("le fil d'activité et la file ont la forme attendue", async () => {
    const ops = await getOperations((await import("@/db/client")).getDb());
    expect(Array.isArray(ops.pending)).toBe(true);
    expect(ops.pendingCount).toBeGreaterThanOrEqual(ops.pending.length);
    for (const o of ops.pending) expect(new Date(o.expiresAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    const feed = await getActivityFeed((await import("@/db/client")).getDb(), 5);
    expect(feed.length).toBeLessThanOrEqual(5);
    for (const f of feed) expect(f.text).toMatch(/MBZ-/);
  });
});
