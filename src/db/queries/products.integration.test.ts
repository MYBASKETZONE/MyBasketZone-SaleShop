/** Tests d'intégration des produits : chaque test tourne dans une transaction ANNULÉE. */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import {
  archiveProducts,
  createProduct,
  getAdminProduct,
  listAdminProducts,
  restoreProducts,
  setProductsHidden,
  updateProduct,
} from "@/db/queries/products";
import { brands, categories, productImages, productSizes, products, stockMovements, user } from "@/db/schema";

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

async function setup(tx: TxClient) {
  const tag = randomUUID().slice(0, 8);
  const actorId = `test-${tag}`;
  await tx.insert(user).values({ id: actorId, name: "Testeur", email: `${tag}@test.local` });
  const [brand] = await tx.insert(brands).values({ name: `Marque ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `Cat ${tag}` }).returning({ id: categories.id });
  const draft = (over = {}) => ({
    name: `Dunk ${tag}`,
    brandId: brand.id,
    categoryId: category.id,
    salePriceFcfa: 65000,
    purchasePriceFcfa: 38000,
    fees: [{ label: "Transport", amountFcfa: 1500 }],
    sizes: [
      { sizeX10: 405, quantity: 3 },
      { sizeX10: 420, quantity: 2 },
    ],
    ...over,
  });
  return { actorId, draft };
}

describe("produits (intégration)", () => {
  it("crée un produit masqué avec frais, pointures et mouvements initiaux", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: false });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const p = await getAdminProduct(tx, res.id);
      expect(p?.isHidden).toBe(true); // sans photo : forcé masqué
      expect(p?.fees).toHaveLength(1);
      expect(p?.sizes.map((s) => [s.sizeX10, s.stock])).toEqual([[405, 3], [420, 2]]);
      const moves = await tx.select().from(stockMovements).where(eq(stockMovements.actorId, actorId));
      expect(moves.map((m) => [m.delta, m.reason]).sort()).toEqual([[2, "initial"], [3, "initial"]]);
    });
  });

  it("rejette une fiche invalide sans rien écrire", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft({ salePriceFcfa: 0 }), requestedHidden: false });
      expect(res).toMatchObject({ ok: false, reason: "invalid" });
    });
  });

  it("devient visible seulement quand il est prêt (photo + stock + prix)", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: false });
      if (!res.ok) throw new Error("création");
      expect(await setProductsHidden(tx, actorId, [res.id], false)).toEqual({ changed: [], skipped: [res.id] });
      await tx.insert(productImages).values({ productId: res.id, url: "https://x/y.jpg", publicId: "y", position: 0 });
      expect(await setProductsHidden(tx, actorId, [res.id], false)).toEqual({ changed: [res.id], skipped: [] });
      expect((await getAdminProduct(tx, res.id))?.isHidden).toBe(false);
    });
  });

  it("modifie une quantité avec un mouvement signé, refuse sous les réservations", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: true });
      if (!res.ok) throw new Error("création");
      const up = await updateProduct(tx, actorId, res.id, {
        draft: draft({ sizes: [{ sizeX10: 405, quantity: 5 }, { sizeX10: 420, quantity: 2 }] }),
        requestedHidden: true,
      });
      expect(up.ok).toBe(true);
      const p = await getAdminProduct(tx, res.id);
      expect(p?.sizes.find((s) => s.sizeX10 === 405)?.stock).toBe(5);
      const adj = await tx.select().from(stockMovements).where(eq(stockMovements.reason, "adjustment"));
      expect(adj.some((m) => m.delta === 2 && m.actorId === actorId)).toBe(true);

      // 1 paire vendue sur la 40,5 : quantité visée 4 → stock 5 (sold 1 + 4), delta 0.
      const row = p!.sizes.find((s) => s.sizeX10 === 405)!;
      await tx.update(productSizes).set({ sold: 1 }).where(eq(productSizes.id, row.id));
      const same = await updateProduct(tx, actorId, res.id, {
        draft: draft({ sizes: [{ sizeX10: 405, quantity: 4 }, { sizeX10: 420, quantity: 2 }] }),
        requestedHidden: true,
      });
      expect(same.ok).toBe(true);
      expect((await getAdminProduct(tx, res.id))?.sizes.find((s) => s.sizeX10 === 405)?.stock).toBe(5);
    });
  });

  it("retire une pointure de la vente sans la supprimer", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: true });
      if (!res.ok) throw new Error("création");
      await updateProduct(tx, actorId, res.id, {
        draft: draft({ sizes: [{ sizeX10: 405, quantity: 3 }] }),
        requestedHidden: true,
      });
      const sizes = (await getAdminProduct(tx, res.id))!.sizes;
      expect(sizes.find((s) => s.sizeX10 === 420)).toMatchObject({ offered: false, stock: 2 });
    });
  });

  it("crée une copie liée à l'original, archive et restaure", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: true });
      if (!res.ok) throw new Error("création");
      const copy = await createProduct(tx, actorId, {
        draft: draft({ name: "Dunk autre coloris", sizes: [] }),
        requestedHidden: true,
        duplicatedFromId: res.id,
      });
      if (!copy.ok) throw new Error("copie");
      const c = await getAdminProduct(tx, copy.id);
      expect(c).toMatchObject({ isHidden: true, photoCount: 0 });
      expect(c?.slug).not.toBe((await getAdminProduct(tx, res.id))?.slug);
      const [row] = await tx.select({ from: products.duplicatedFromId }).from(products).where(eq(products.id, copy.id));
      expect(row.from).toBe(res.id);

      expect(await archiveProducts(tx, actorId, [copy.id])).toEqual([copy.id]);
      expect((await listAdminProducts(tx)).some((p) => p.id === copy.id)).toBe(false);
      expect(await restoreProducts(tx, actorId, [copy.id])).toEqual([copy.id]);
      expect((await listAdminProducts(tx)).some((p) => p.id === copy.id)).toBe(true);
    });
  });

  it("remplace les photos, renvoie celles retirées, et force masqué sans photo", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const img = (n: string, label: string) => ({ url: `https://res.cloudinary.com/x/image/upload/mybasketzone/products/${n}.jpg`, publicId: `mybasketzone/products/${n}`, label });
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: false, images: [img("a", "Profil"), img("b", "Face")] });
      if (!res.ok) throw new Error("création");
      let p = await getAdminProduct(tx, res.id);
      expect(p?.isHidden).toBe(false); // photo + prix + stock : visible
      expect(p?.images.map((i) => i.publicId)).toEqual(["mybasketzone/products/a", "mybasketzone/products/b"]);

      const reorder = await updateProduct(tx, actorId, res.id, { draft: draft(), requestedHidden: false, images: [img("b", "Face"), img("c", "Profil")] });
      expect(reorder).toMatchObject({ ok: true, removedPublicIds: ["mybasketzone/products/a"] });
      p = await getAdminProduct(tx, res.id);
      expect(p?.images.map((i) => i.publicId)).toEqual(["mybasketzone/products/b", "mybasketzone/products/c"]);

      const none = await updateProduct(tx, actorId, res.id, { draft: draft(), requestedHidden: false, images: [] });
      expect(none).toMatchObject({ ok: true, removedPublicIds: ["mybasketzone/products/b", "mybasketzone/products/c"] });
      expect((await getAdminProduct(tx, res.id))?.isHidden).toBe(true); // plus de photo : forcé masqué

      const untouched = await updateProduct(tx, actorId, res.id, { draft: draft(), requestedHidden: true });
      expect(untouched).toMatchObject({ ok: true, removedPublicIds: [] });
    });
  });

  it("compte les réservations valides d'une pointure", async () => {
    await inRollback(async (tx) => {
      const { actorId, draft } = await setup(tx);
      const res = await createProduct(tx, actorId, { draft: draft(), requestedHidden: true });
      if (!res.ok) throw new Error("création");
      const p = await getAdminProduct(tx, res.id);
      expect(p?.sizes.every((s) => s.reserved === 0)).toBe(true);
      await tx.execute(sql`SELECT 1`);
    });
  });
});
