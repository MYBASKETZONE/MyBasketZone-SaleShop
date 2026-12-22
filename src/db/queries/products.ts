import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import {
  auditLog,
  brands,
  categories,
  costLines,
  productImages,
  productSizes,
  products,
  stockMovements,
} from "@/db/schema";
import type { PhotoInput } from "@/lib/rules/photos";
import {
  type ProductDraft,
  effectiveHidden,
  quantityChange,
  readiness,
  slugify,
  validateProductDraft,
} from "@/lib/rules/product";
import { watchStock } from "@/db/queries/stock-alerts";
import type { StockDrop } from "@/lib/rules/stock-alerts";

type Reader = Db | TxClient;

/* ------------------------------------------------------------------ lectures */

export type AdminProductSize = {
  id: string;
  sizeX10: number;
  stock: number;
  sold: number;
  /** Réservations encore valides (commande en attente de paiement non expirée). */
  reserved: number;
  offered: boolean;
};

export type ProductFee = { id: string; label: string; amountFcfa: number };
export type ProductImageRow = { id: string; url: string; publicId: string; label: string | null; position: number };

export type AdminProductRow = {
  id: string;
  slug: string;
  name: string;
  brandId: string;
  brand: string;
  categoryId: string;
  category: string;
  isHidden: boolean;
  salePriceFcfa: number;
  purchasePriceFcfa: number;
  feesFcfa: number;
  photoCount: number;
  coverUrl: string | null;
  description: string | null;
  fees: ProductFee[];
  images: ProductImageRow[];
  sizes: AdminProductSize[];
};

/** Réservations valides d'une pointure : même définition que la réservation (règle 4). */
const RESERVED_SQL = sql`(
  SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
  WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
    AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
)`;

type RawRow = {
  id: string;
  slug: string;
  name: string;
  brand_id: string;
  brand: string;
  category_id: string;
  category: string;
  is_hidden: boolean;
  sale: number;
  purchase: number;
  fees: number;
  photo_count: number;
  cover: string | null;
  description: string | null;
  fee_lines: { id: string; label: string; amount: number }[];
  imgs: { id: string; url: string; public_id: string; label: string | null; position: number }[];
  sizes: {
    id: string;
    size_x10: number;
    stock: number;
    sold: number;
    reserved: number;
    offered: boolean;
  }[];
};

function mapRow(r: RawRow): AdminProductRow {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    brandId: r.brand_id,
    brand: r.brand,
    categoryId: r.category_id,
    category: r.category,
    isHidden: r.is_hidden,
    salePriceFcfa: r.sale,
    purchasePriceFcfa: r.purchase,
    feesFcfa: r.fees,
    photoCount: r.photo_count,
    coverUrl: r.cover,
    description: r.description,
    fees: r.fee_lines.map((f) => ({ id: f.id, label: f.label, amountFcfa: f.amount })),
    images: [...r.imgs]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ id: i.id, url: i.url, publicId: i.public_id, label: i.label, position: i.position })),
    sizes: [...r.sizes]
      .sort((a, b) => a.size_x10 - b.size_x10)
      .map((s) => ({
        id: s.id,
        sizeX10: s.size_x10,
        stock: s.stock,
        sold: s.sold,
        reserved: s.reserved,
        offered: s.offered,
      })),
  };
}

async function fetchRows(db: Reader, where: ReturnType<typeof sql>): Promise<AdminProductRow[]> {
  const result = await db.execute<RawRow>(sql`
    SELECT p.id, p.slug, p.name, p.brand_id, b.name AS brand, p.category_id, c.name AS category,
           p.is_hidden, p.sale_price_fcfa AS sale, p.purchase_price_fcfa AS purchase,
           COALESCE((SELECT sum(cl.amount_fcfa) FROM cost_lines cl WHERE cl.product_id = p.id), 0)::int AS fees,
           (SELECT count(*)::int FROM product_images pi WHERE pi.product_id = p.id) AS photo_count,
           (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS cover,
           p.description,
           COALESCE((SELECT json_agg(json_build_object('id', cl.id, 'label', cl.label, 'amount', cl.amount_fcfa)
                                     ORDER BY cl.created_at, cl.id)
                     FROM cost_lines cl WHERE cl.product_id = p.id), '[]'::json) AS fee_lines,
           COALESCE((SELECT json_agg(json_build_object('id', pi.id, 'url', pi.url, 'public_id', pi.public_id, 'label', pi.label, 'position', pi.position))
                     FROM product_images pi WHERE pi.product_id = p.id), '[]'::json) AS imgs,
           COALESCE((
             SELECT json_agg(json_build_object(
               'id', ps.id, 'size_x10', ps.size_x10, 'stock', ps.stock, 'sold', ps.sold,
               'reserved', ${RESERVED_SQL}, 'offered', ps.offered))
             FROM product_sizes ps WHERE ps.product_id = p.id), '[]'::json) AS sizes
    FROM products p
    JOIN brands b ON b.id = p.brand_id
    JOIN categories c ON c.id = p.category_id
    WHERE ${where}
    ORDER BY p.created_at DESC, p.name`);
  return result.rows.map(mapRow);
}

/** Tous les produits non archivés (le catalogue reste petit : filtres appliqués en mémoire). */
export function listAdminProducts(db: Reader): Promise<AdminProductRow[]> {
  return fetchRows(db, sql`p.archived_at IS NULL`);
}

export async function getAdminProduct(db: Reader, id: string): Promise<AdminProductRow | null> {
  const [row] = await fetchRows(db, sql`p.id = ${id} AND p.archived_at IS NULL`);
  return row ?? null;
}

export async function listBrandsAndCategories(db: Reader) {
  const [brandRows, categoryRows] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.name)),
    db.select().from(categories).orderBy(asc(categories.name)),
  ]);
  return { brands: brandRows, categories: categoryRows };
}

/* ------------------------------------------------------------------ écritures */

export type ProductWriteResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; reason: "invalid" | "not_found" | "below_reserved" | "unknown_reference"; details?: string[] };

async function uniqueSlug(tx: TxClient, name: string, ignoreId?: string): Promise<string> {
  const base = slugify(name) || "produit";
  const taken = await tx
    .select({ id: products.id, slug: products.slug })
    .from(products)
    .where(sql`${products.slug} = ${base} OR ${products.slug} LIKE ${base + "-%"}`);
  const used = new Set(taken.filter((t) => t.id !== ignoreId).map((t) => t.slug));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

async function audit(
  tx: TxClient,
  actorId: string,
  action: string,
  entityId: string,
  diff?: Record<string, unknown>,
) {
  await tx.insert(auditLog).values({ actorId, action, entityType: "product", entityId, diff });
}

async function referencesExist(tx: TxClient, d: ProductDraft): Promise<boolean> {
  const [b] = await tx.select({ id: brands.id }).from(brands).where(eq(brands.id, d.brandId));
  const [c] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.id, d.categoryId));
  return Boolean(b && c);
}

export type SaveProductInput = {
  draft: ProductDraft;
  description?: string | null;
  /** Visibilité demandée ; un produit incomplet reste masqué quoi qu'il arrive. */
  requestedHidden: boolean;
  /** Produit d'origine quand la fiche vient de « Dupliquer pour un autre coloris ». */
  duplicatedFromId?: string | null;
  /** Photos dans l'ordre (la première = couverture). `undefined` = ne pas toucher aux photos. */
  images?: PhotoInput[];
};

/** Remplace l'ensemble des photos d'un produit ; renvoie les identifiants Cloudinary retirés. */
async function replaceImages(tx: TxClient, productId: string, images: PhotoInput[]): Promise<string[]> {
  const before = await tx
    .select({ publicId: productImages.publicId })
    .from(productImages)
    .where(eq(productImages.productId, productId));
  await tx.delete(productImages).where(eq(productImages.productId, productId));
  if (images.length > 0) {
    await tx.insert(productImages).values(
      images.map((img, position) => ({ productId, url: img.url, publicId: img.publicId, label: img.label, position })),
    );
  }
  const kept = new Set(images.map((i) => i.publicId));
  return before.map((b) => b.publicId).filter((id) => !kept.has(id));
}

/** Crée un produit (masqué par défaut), ses frais, ses pointures et les mouvements de stock initiaux. */
export async function createProduct(
  tx: TxClient,
  actorId: string,
  input: SaveProductInput,
): Promise<ProductWriteResult<{ id: string }>> {
  const errors = validateProductDraft(input.draft);
  if (errors.length > 0) return { ok: false, reason: "invalid", details: errors };
  if (!(await referencesExist(tx, input.draft))) return { ok: false, reason: "unknown_reference" };

  const d = input.draft;
  const pairs = d.sizes.reduce((n, s) => n + s.quantity, 0);
  const hidden = effectiveHidden(
    input.requestedHidden,
    readiness({
      name: d.name,
      photoCount: input.images?.length ?? 0,
      saleFcfa: d.salePriceFcfa,
      purchaseFcfa: d.purchasePriceFcfa,
      pairsInStock: pairs,
    }),
  );

  const [created] = await tx
    .insert(products)
    .values({
      slug: await uniqueSlug(tx, d.name),
      name: d.name.trim(),
      brandId: d.brandId,
      categoryId: d.categoryId,
      description: input.description ?? null,
      salePriceFcfa: d.salePriceFcfa,
      purchasePriceFcfa: d.purchasePriceFcfa,
      isHidden: hidden,
      duplicatedFromId: input.duplicatedFromId ?? null,
    })
    .returning({ id: products.id });

  if (d.fees.length > 0) {
    await tx
      .insert(costLines)
      .values(d.fees.map((f) => ({ productId: created.id, label: f.label.trim(), amountFcfa: f.amountFcfa })));
  }
  if (d.sizes.length > 0) {
    const sizes = await tx
      .insert(productSizes)
      .values(d.sizes.map((s) => ({ productId: created.id, sizeX10: s.sizeX10, stock: s.quantity })))
      .returning({ id: productSizes.id, stock: productSizes.stock });
    const movements = sizes
      .filter((s) => s.stock > 0)
      .map((s) => ({ productSizeId: s.id, delta: s.stock, reason: "initial" as const, actorId }));
    if (movements.length > 0) await tx.insert(stockMovements).values(movements);
  }
  if (input.images && input.images.length > 0) await replaceImages(tx, created.id, input.images);
  await audit(tx, actorId, "product.create", created.id, { name: d.name, pairs });
  return { ok: true, id: created.id };
}

/**
 * Modifie un produit. Les pointures de la fiche sont « proposées » ; celles qui n'y figurent plus
 * sont retirées de la vente (`offered = false`) sans toucher à l'historique. Une quantité modifiée
 * crée un mouvement « ajustement » signé.
 */
export async function updateProduct(
  tx: TxClient,
  actorId: string,
  id: string,
  input: SaveProductInput,
): Promise<ProductWriteResult<{ removedPublicIds: string[]; stockAlerts?: StockDrop[] }>> {
  const errors = validateProductDraft(input.draft);
  if (errors.length > 0) return { ok: false, reason: "invalid", details: errors };
  if (!(await referencesExist(tx, input.draft))) return { ok: false, reason: "unknown_reference" };

  const locked = await tx.execute<{ id: string }>(
    sql`SELECT id FROM products WHERE id = ${id} AND archived_at IS NULL FOR UPDATE`,
  );
  if (locked.rows.length === 0) return { ok: false, reason: "not_found" };
  // Verrou des pointures dans l'ordre des ids, comme la réservation (pas d'interblocage).
  await tx.execute(sql`SELECT id FROM product_sizes WHERE product_id = ${id} ORDER BY id FOR UPDATE`);

  const existing = await tx.execute<{
    id: string;
    size_x10: number;
    stock: number;
    sold: number;
    reserved: number;
  }>(sql`
    SELECT ps.id, ps.size_x10, ps.stock, ps.sold, ${RESERVED_SQL} AS reserved
    FROM product_sizes ps WHERE ps.product_id = ${id}`);
  const bySize = new Map(existing.rows.map((r) => [r.size_x10, r]));
  const d = input.draft;

  // 1. Vérifier toutes les quantités avant d'écrire quoi que ce soit.
  const plans: { sizeX10: number; row?: (typeof existing.rows)[number]; quantity: number; newStock: number; delta: number }[] = [];
  const belowReserved: string[] = [];
  for (const s of d.sizes) {
    const row = bySize.get(s.sizeX10);
    if (!row) {
      plans.push({ sizeX10: s.sizeX10, quantity: s.quantity, newStock: s.quantity, delta: s.quantity });
      continue;
    }
    const change = quantityChange(row, s.quantity);
    if (!change.ok) {
      belowReserved.push(String(s.sizeX10));
      continue;
    }
    plans.push({ sizeX10: s.sizeX10, row, quantity: s.quantity, newStock: change.newStock, delta: change.delta });
  }
  if (belowReserved.length > 0) return { ok: false, reason: "below_reserved", details: belowReserved };

  // 2. Écrire.
  const stockDrops = await watchStock(tx, existing.rows.map((r) => r.id));
  for (const plan of plans) {
    if (!plan.row) {
      const [size] = await tx
        .insert(productSizes)
        .values({ productId: id, sizeX10: plan.sizeX10, stock: plan.newStock })
        .returning({ id: productSizes.id });
      if (plan.delta !== 0) {
        await tx.insert(stockMovements).values({ productSizeId: size.id, delta: plan.delta, reason: "adjustment", actorId });
      }
      continue;
    }
    await tx
      .update(productSizes)
      .set({ stock: plan.newStock, offered: true, updatedAt: sql`now()` })
      .where(eq(productSizes.id, plan.row.id));
    if (plan.delta !== 0) {
      await tx.insert(stockMovements).values({ productSizeId: plan.row.id, delta: plan.delta, reason: "adjustment", actorId });
    }
  }
  const keptSizes = new Set(d.sizes.map((s) => s.sizeX10));
  const removedIds = existing.rows.filter((r) => !keptSizes.has(r.size_x10)).map((r) => r.id);
  if (removedIds.length > 0) {
    await tx.update(productSizes).set({ offered: false, updatedAt: sql`now()` }).where(inArray(productSizes.id, removedIds));
  }

  // 3. Frais : remplacés en bloc.
  await tx.delete(costLines).where(eq(costLines.productId, id));
  if (d.fees.length > 0) {
    await tx.insert(costLines).values(d.fees.map((f) => ({ productId: id, label: f.label.trim(), amountFcfa: f.amountFcfa })));
  }

  // 4. Fiche + visibilité (forcée « masqué » si incomplet).
  const removedPublicIds = input.images ? await replaceImages(tx, id, input.images) : [];
  const [{ n: photoCount }] = (await tx.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM product_images WHERE product_id = ${id}`,
  )).rows;
  const pairsInStock = d.sizes.reduce((n, s) => n + s.quantity, 0);
  const hidden = effectiveHidden(
    input.requestedHidden,
    readiness({
      name: d.name,
      photoCount,
      saleFcfa: d.salePriceFcfa,
      purchaseFcfa: d.purchasePriceFcfa,
      pairsInStock,
    }),
  );
  await tx
    .update(products)
    .set({
      name: d.name.trim(),
      slug: await uniqueSlug(tx, d.name, id),
      brandId: d.brandId,
      categoryId: d.categoryId,
      description: input.description ?? null,
      salePriceFcfa: d.salePriceFcfa,
      purchasePriceFcfa: d.purchasePriceFcfa,
      isHidden: hidden,
      updatedAt: sql`now()`,
    })
    .where(eq(products.id, id));
  await audit(tx, actorId, "product.update", id, {
    name: d.name,
    salePriceFcfa: d.salePriceFcfa,
    purchasePriceFcfa: d.purchasePriceFcfa,
    stockDeltas: plans.filter((p) => p.delta !== 0).map((p) => ({ sizeX10: p.sizeX10, delta: p.delta })),
    removedSizes: removedIds.length,
    photos: input.images ? input.images.length : undefined,
  });
  return { ok: true, removedPublicIds, stockAlerts: await stockDrops() };
}

/** Masque ou rend visible. Rendre visible ignore les produits incomplets (renvoyés dans `skipped`). */
export async function setProductsHidden(
  tx: TxClient,
  actorId: string,
  ids: string[],
  hidden: boolean,
): Promise<{ changed: string[]; skipped: string[] }> {
  if (ids.length === 0) return { changed: [], skipped: [] };
  const rows = (await fetchRows(tx, sql`p.id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) AND p.archived_at IS NULL`));
  const changed: string[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    const pairs = row.sizes.filter((s) => s.offered).reduce((n, s) => n + (s.stock - s.sold), 0);
    const ready = readiness({
      name: row.name,
      photoCount: row.photoCount,
      saleFcfa: row.salePriceFcfa,
      purchaseFcfa: row.purchasePriceFcfa,
      pairsInStock: pairs,
    }).ready;
    if (!hidden && !ready) {
      skipped.push(row.id);
      continue;
    }
    changed.push(row.id);
  }
  if (changed.length > 0) {
    await tx.update(products).set({ isHidden: hidden, updatedAt: sql`now()` }).where(inArray(products.id, changed));
    await tx.insert(auditLog).values(
      changed.map((id) => ({
        actorId,
        action: hidden ? "product.hide" : "product.show",
        entityType: "product",
        entityId: id,
      })),
    );
  }
  return { changed, skipped };
}

/** « Supprimer » = archiver (des commandes référencent le produit). Invisible côté client dès l'archivage. */
export async function archiveProducts(tx: TxClient, actorId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .update(products)
    .set({ archivedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(inArray(products.id, ids), isNull(products.archivedAt)))
    .returning({ id: products.id });
  const done = rows.map((r) => r.id);
  if (done.length > 0) {
    await tx
      .insert(auditLog)
      .values(done.map((id) => ({ actorId, action: "product.archive", entityType: "product", entityId: id })));
  }
  return done;
}

/** Annule une suppression (toast « Annuler ») : le produit revient tel qu'il était. */
export async function restoreProducts(tx: TxClient, actorId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .update(products)
    .set({ archivedAt: null, updatedAt: sql`now()` })
    .where(inArray(products.id, ids))
    .returning({ id: products.id });
  const done = rows.map((r) => r.id);
  if (done.length > 0) {
    await tx
      .insert(auditLog)
      .values(done.map((id) => ({ actorId, action: "product.restore", entityType: "product", entityId: id })));
  }
  return done;
}
