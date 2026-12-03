/** Tests d'intégration de l'import initial : chaque test tourne dans une transaction ANNULÉE. */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { getImportRun, runInitialImport } from "@/db/queries/import";
import { getAdminProduct, listAdminProducts } from "@/db/queries/products";
import { brands, categories, costLines, importRuns, stockMovements, user } from "@/db/schema";
import { type ImportProduct } from "@/lib/rules/import";
import { duplicateKey } from "@/lib/rules/product";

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
  const [brand] = await tx.insert(brands).values({ name: `Marque ${tag}` }).returning({ name: brands.name });
  const [category] = await tx.insert(categories).values({ name: `Cat ${tag}` }).returning({ name: categories.name });
  const make = (name: string, over: Partial<ImportProduct> = {}): ImportProduct => ({
    key: duplicateKey(over.brand ?? brand.name, name),
    name,
    brand: brand.name,
    category: category.name,
    salePriceFcfa: 65000,
    purchasePriceFcfa: 38000,
    sizes: [{ sizeX10: 400, quantity: 4 }, { sizeX10: 405, quantity: 2 }],
    lines: [2, 3],
    ...over,
  });
  return { actorId, brand: brand.name, category: category.name, make, tag };
}

const base = { fileName: "stock.xlsx", decisions: {}, skippedLines: 0 };

describe("import initial (intégration)", () => {
  it("crée les produits masqués avec forfait, stock et mouvements « import », puis se verrouille", async () => {
    await inRollback(async (tx) => {
      // Pour ne pas dépendre d'un import déjà fait en base : la base de développement doit être vierge d'import.
      expect(await getImportRun(tx)).toBeNull();
      const { actorId, make, tag } = await setup(tx);
      const res = await runInitialImport(tx, actorId, { ...base, products: [make(`Dunk ${tag}`), make(`Samba ${tag}`)] });
      expect(res).toMatchObject({ ok: true, summary: { created: 2, updated: 0, skipped: 0, pairs: 12 } });

      const list = (await listAdminProducts(tx)).filter((p) => p.name.endsWith(tag));
      expect(list).toHaveLength(2);
      expect(list.every((p) => p.isHidden && p.photoCount === 0)).toBe(true);
      expect(list[0].fees).toMatchObject([{ label: "Forfait import initial", amountFcfa: 4500 }]);
      const moves = await tx.select().from(stockMovements).where(eq(stockMovements.actorId, actorId));
      expect(moves.every((m) => m.reason === "import")).toBe(true);
      expect(moves.reduce((n, m) => n + m.delta, 0)).toBe(12);

      expect(await getImportRun(tx)).toMatchObject({ productsCount: 2, pairsCount: 12 });
      // Deuxième tentative : refusée.
      const again = await runInitialImport(tx, actorId, { ...base, products: [make(`Autre ${tag}`)] });
      expect(again).toEqual({ ok: false, reason: "already_done" });
      expect((await tx.select().from(importRuns)).length).toBe(1);
    });
  });

  it("crée la marque inconnue, refuse la catégorie inconnue", async () => {
    await inRollback(async (tx) => {
      const { actorId, make, tag, category } = await setup(tx);
      const unknownCat = await runInitialImport(tx, actorId, { ...base, products: [make(`A ${tag}`, { category: "Inexistante" })] });
      expect(unknownCat).toMatchObject({ ok: false, reason: "unknown_category" });
      const newBrand = `Nouvelle ${tag}`;
      const res = await runInitialImport(tx, actorId, { ...base, products: [make(`B ${tag}`, { brand: newBrand, key: duplicateKey(newBrand, `B ${tag}`), category })] });
      expect(res).toMatchObject({ ok: true, brandsCreated: [newBrand] });
    });
  });

  it("rejette les données invalides sans rien écrire", async () => {
    await inRollback(async (tx) => {
      const { actorId, make, tag } = await setup(tx);
      expect(await runInitialImport(tx, actorId, { ...base, products: [make(`A ${tag}`, { purchasePriceFcfa: 0 })] })).toMatchObject({ ok: false, reason: "invalid" });
      expect(await runInitialImport(tx, actorId, { ...base, products: [make(`A ${tag}`, { sizes: [{ sizeX10: 355, quantity: 1 }] })] })).toMatchObject({ ok: false, reason: "invalid" });
      expect(await runInitialImport(tx, actorId, { ...base, products: [make(`A ${tag}`, { key: "faux" })] })).toMatchObject({ ok: false, reason: "invalid" });
      expect(await runInitialImport(tx, actorId, { ...base, products: [make(`A ${tag}`), make(`A ${tag}`)] })).toMatchObject({ ok: false, reason: "invalid" });
      expect(await runInitialImport(tx, actorId, { ...base, products: [] })).toMatchObject({ ok: false, reason: "empty" });
      expect(await getImportRun(tx)).toBeNull();
    });
  });

  it("applique les choix pour les doublons du catalogue", async () => {
    // Le catalogue existant est créé hors import (le verrou n'autorise qu'un seul import).
    await inRollback(async (tx) => {
      const { actorId, make, tag, brand, category } = await setup(tx);
      const { createProduct } = await import("@/db/queries/products");
      const [b] = await tx.select().from(brands).where(eq(brands.name, brand));
      const [c] = await tx.select().from(categories).where(eq(categories.name, category));
      const mk = async (name: string) => {
        const r = await createProduct(tx, actorId, {
          draft: { name, brandId: b.id, categoryId: c.id, salePriceFcfa: 60000, purchasePriceFcfa: 36000, fees: [], sizes: [{ sizeX10: 410, quantity: 5 }] },
          requestedHidden: true,
        });
        if (!r.ok) throw new Error("création");
        return r.id;
      };
      const priceId = await mk(`Dunk ${tag}`);
      await mk(`Samba ${tag}`);
      const dunk = make(`Dunk ${tag}`, { salePriceFcfa: 67000, purchasePriceFcfa: 39500 });
      const samba = make(`Samba ${tag}`);
      const chuck = make(`Chuck ${tag}`);

      expect(await runInitialImport(tx, actorId, { ...base, products: [dunk, chuck] })).toMatchObject({ ok: false, reason: "unresolved_duplicate" });
      const res = await runInitialImport(tx, actorId, {
        ...base,
        skippedLines: 2,
        products: [dunk, samba, chuck],
        decisions: { [dunk.key]: "price", [samba.key]: "skip" },
      });
      expect(res).toMatchObject({ ok: true, summary: { created: 1, updated: 1, skipped: 3, pairs: 6 } });
      const updated = await getAdminProduct(tx, priceId);
      expect(updated).toMatchObject({ salePriceFcfa: 67000, purchasePriceFcfa: 39500 });
      expect(updated?.sizes[0].stock).toBe(5); // le stock n'a pas bougé
      const fees = await tx.select().from(costLines);
      expect(fees.filter((f) => f.label === "Forfait import initial").length).toBeGreaterThanOrEqual(1);
    });
  });
});
