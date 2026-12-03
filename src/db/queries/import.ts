import { eq, isNull, sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import {
  auditLog,
  brands,
  categories,
  costLines,
  importRuns,
  productSizes,
  products,
  stockMovements,
} from "@/db/schema";
import {
  type DuplicateDecision,
  IMPORT_FEE_LABEL,
  IMPORT_FLAT_FEE_FCFA,
  type ImportProduct,
  type ImportSummary,
  pairsOf,
} from "@/lib/rules/import";
import { duplicateKey, slugify, validateProductDraft } from "@/lib/rules/product";

const loose = (s: string) => slugify(s);

export type ImportInput = {
  fileName: string;
  products: ImportProduct[];
  /** Décision pour chaque produit déjà au catalogue (clé = marque + nom normalisés). */
  decisions: Record<string, DuplicateDecision>;
  /** Lignes ignorées par la personne (pour le bilan). */
  skippedLines: number;
};

export type ImportReportLine = { name: string; brand: string; result: "created" | "updated" | "skipped"; pairs: number };

export type ImportResult =
  | { ok: true; summary: ImportSummary; brandsCreated: string[]; report: ImportReportLine[] }
  | {
      ok: false;
      reason: "already_done" | "invalid" | "unknown_category" | "unresolved_duplicate" | "empty";
      details?: string[];
    };

/** Le fichier a-t-il déjà été importé ? (la ligne unique d'`import_runs` sert de verrou) */
export async function getImportRun(db: Pick<TxClient, "select">) {
  const [run] = await db.select().from(importRuns).limit(1);
  return run ?? null;
}

/**
 * Import initial, utilisable UNE seule fois. Tout ou rien : une seule transaction.
 * Les données du navigateur ne sont pas crues : tout est revérifié ici.
 */
export async function runInitialImport(tx: TxClient, actorId: string, input: ImportInput): Promise<ImportResult> {
  if (input.products.length === 0) return { ok: false, reason: "empty" };

  // 1. Revérification de chaque produit et de leurs clés.
  const seen = new Set<string>();
  const invalid: string[] = [];
  for (const p of input.products) {
    const errors = validateProductDraft({
      name: p.name,
      brandId: p.brand.trim() ? "x" : "",
      categoryId: p.category.trim() ? "x" : "",
      salePriceFcfa: p.salePriceFcfa,
      purchasePriceFcfa: p.purchasePriceFcfa,
      fees: [],
      sizes: p.sizes,
    });
    if (p.purchasePriceFcfa <= 0) errors.push("purchase_price_invalid");
    if (p.sizes.length === 0) errors.push("size_invalid");
    const key = duplicateKey(p.brand, p.name);
    if (errors.length > 0 || seen.has(key) || p.key !== key) invalid.push(p.name);
    seen.add(key);
  }
  if (invalid.length > 0) return { ok: false, reason: "invalid", details: invalid };

  // 2. Références existantes.
  const [brandRows, categoryRows, existingRows, slugRows] = await Promise.all([
    tx.select().from(brands),
    tx.select().from(categories),
    tx
      .select({ id: products.id, name: products.name, brand: brands.name })
      .from(products)
      .innerJoin(brands, eq(brands.id, products.brandId))
      .where(isNull(products.archivedAt)),
    tx.select({ slug: products.slug }).from(products),
  ]);
  const categoryByLoose = new Map(categoryRows.map((c) => [loose(c.name), c.id]));
  const unknownCategories = [...new Set(input.products.filter((p) => !categoryByLoose.has(loose(p.category))).map((p) => p.category))];
  if (unknownCategories.length > 0) return { ok: false, reason: "unknown_category", details: unknownCategories };

  // 3. Plan : créer, mettre à jour le prix, ou ignorer.
  const existingByKey = new Map(existingRows.map((e) => [duplicateKey(e.brand, e.name), e.id]));
  const toCreate: ImportProduct[] = [];
  const toUpdate: { product: ImportProduct; id: string }[] = [];
  const report: ImportReportLine[] = [];
  for (const p of input.products) {
    const existingId = existingByKey.get(p.key) ?? existingByKey.get(duplicateKey(p.brand, p.name));
    const decision = existingId ? input.decisions[p.key] : "create";
    if (!decision) return { ok: false, reason: "unresolved_duplicate", details: [p.name] };
    if (decision === "skip") report.push({ name: p.name, brand: p.brand, result: "skipped", pairs: 0 });
    else if (decision === "price") toUpdate.push({ product: p, id: existingId! });
    else toCreate.push(p);
  }
  const createdPairs = toCreate.reduce((n, p) => n + pairsOf(p), 0);

  // 4. Verrou : un second import (même simultané) échoue ici.
  const locked = await tx
    .insert(importRuns)
    .values({ actorId, fileName: input.fileName.slice(0, 200), productsCount: toCreate.length, pairsCount: createdPairs })
    .onConflictDoNothing()
    .returning({ id: importRuns.id });
  if (locked.length === 0) return { ok: false, reason: "already_done" };

  // 5. Marques manquantes.
  const brandByLoose = new Map(brandRows.map((b) => [loose(b.name), b.id]));
  const missingBrands = new Map<string, string>();
  for (const p of toCreate) if (!brandByLoose.has(loose(p.brand))) missingBrands.set(loose(p.brand), p.brand.trim());
  if (missingBrands.size > 0) {
    const inserted = await tx
      .insert(brands)
      .values([...missingBrands.values()].map((name) => ({ name })))
      .returning({ id: brands.id, name: brands.name });
    for (const b of inserted) brandByLoose.set(loose(b.name), b.id);
  }

  // 6. Produits, frais, pointures, mouvements : une insertion groupée chacun.
  if (toCreate.length > 0) {
    const usedSlugs = new Set(slugRows.map((s) => s.slug));
    const slugFor = (name: string) => {
      const base = slugify(name) || "produit";
      let slug = base;
      for (let n = 2; usedSlugs.has(slug); n++) slug = `${base}-${n}`;
      usedSlugs.add(slug);
      return slug;
    };
    const rows = toCreate.map((p) => ({ p, slug: slugFor(p.name) }));
    const created = await tx
      .insert(products)
      .values(
        rows.map(({ p, slug }) => ({
          slug,
          name: p.name.trim(),
          brandId: brandByLoose.get(loose(p.brand))!,
          categoryId: categoryByLoose.get(loose(p.category))!,
          salePriceFcfa: p.salePriceFcfa,
          purchasePriceFcfa: p.purchasePriceFcfa,
          isHidden: true, // pas de photo : tout arrive « Masqué »
        })),
      )
      .returning({ id: products.id, slug: products.slug });
    const idBySlug = new Map(created.map((c) => [c.slug, c.id]));

    await tx.insert(costLines).values(
      rows.map(({ slug }) => ({ productId: idBySlug.get(slug)!, label: IMPORT_FEE_LABEL, amountFcfa: IMPORT_FLAT_FEE_FCFA })),
    );
    const sizeRows = rows.flatMap(({ p, slug }) =>
      p.sizes.map((s) => ({ productId: idBySlug.get(slug)!, sizeX10: s.sizeX10, stock: s.quantity })),
    );
    const sizes = await tx
      .insert(productSizes)
      .values(sizeRows)
      .returning({ id: productSizes.id, productId: productSizes.productId, sizeX10: productSizes.sizeX10, stock: productSizes.stock });
    const movements = sizes.filter((s) => s.stock > 0).map((s) => ({
      productSizeId: s.id,
      delta: s.stock,
      reason: "import" as const,
      note: input.fileName.slice(0, 200),
      actorId,
    }));
    if (movements.length > 0) await tx.insert(stockMovements).values(movements);
    await tx.insert(auditLog).values(
      rows.map(({ p, slug }) => ({
        actorId,
        action: "product.create",
        entityType: "product",
        entityId: idBySlug.get(slug)!,
        diff: { source: "import", name: p.name, pairs: pairsOf(p) },
      })),
    );
    for (const { p } of rows) report.push({ name: p.name, brand: p.brand, result: "created", pairs: pairsOf(p) });
  }

  // 7. Mises à jour de prix (doublons : on ne touche ni au stock ni aux photos).
  for (const { product: p, id } of toUpdate) {
    const [before] = await tx
      .select({ sale: products.salePriceFcfa, buy: products.purchasePriceFcfa })
      .from(products)
      .where(eq(products.id, id));
    await tx
      .update(products)
      .set({ salePriceFcfa: p.salePriceFcfa, purchasePriceFcfa: p.purchasePriceFcfa, updatedAt: sql`now()` })
      .where(eq(products.id, id));
    await tx.insert(auditLog).values({
      actorId,
      action: "product.price_update",
      entityType: "product",
      entityId: id,
      diff: { source: "import", before, after: { sale: p.salePriceFcfa, buy: p.purchasePriceFcfa } },
    });
    report.push({ name: p.name, brand: p.brand, result: "updated", pairs: 0 });
  }

  const summary: ImportSummary = {
    created: toCreate.length,
    updated: toUpdate.length,
    skipped: report.filter((r) => r.result === "skipped").length + input.skippedLines,
    pairs: createdPairs,
  };
  await tx.insert(auditLog).values({
    actorId,
    action: "import.run",
    entityType: "import",
    entityId: "1",
    diff: { fileName: input.fileName, ...summary, brandsCreated: [...missingBrands.values()] },
  });
  return { ok: true, summary, brandsCreated: [...missingBrands.values()], report };
}
