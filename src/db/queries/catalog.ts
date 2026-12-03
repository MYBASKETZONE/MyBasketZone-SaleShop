import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { getDb } from "@/db/client";
import {
  brands,
  categories,
  productImages,
  productSizes,
  products,
  settings,
} from "@/db/schema";
import { CATALOG_TAG } from "@/lib/catalog-cache";
import type { CatalogProduct, ReservedBySize } from "@/lib/rules/catalog";

/** Produit vendable côté client : ni masqué, ni archivé (visibilité lue à chaque rechargement du cache). */
const visible = and(eq(products.isHidden, false), isNull(products.archivedAt));

export type CatalogData = {
  products: CatalogProduct[];
  lowStockThreshold: number;
  reservationHours: number;
};

/**
 * Catalogue public (règle 9) : mis en cache, invalidé par `invalidateCatalog()` à chaque
 * modification de produit ou de stock. Il ne contient PAS les réservations : elles changent à
 * chaque commande et se lisent en direct (`getReservedBySize`).
 */
export async function getCatalog(): Promise<CatalogData> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const db = getDb();
  const [config] = await db.select().from(settings).limit(1);
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      brand: brands.name,
      category: categories.name,
      priceFcfa: products.salePriceFcfa,
      soldCount: products.soldCount,
      createdAt: products.createdAt,
    })
    .from(products)
    .innerJoin(brands, eq(brands.id, products.brandId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(visible);

  const [images, sizes] = await Promise.all([
    db
      .selectDistinctOn([productImages.productId], {
        productId: productImages.productId,
        url: productImages.url,
      })
      .from(productImages)
      .orderBy(productImages.productId, asc(productImages.position)),
    db
      .select({
        id: productSizes.id,
        productId: productSizes.productId,
        sizeX10: productSizes.sizeX10,
        stock: productSizes.stock,
        sold: productSizes.sold,
      })
      .from(productSizes)
      .where(eq(productSizes.offered, true)),
  ]);

  const imageByProduct = new Map(images.map((i) => [i.productId, i.url]));
  const sizesByProduct = new Map<string, CatalogProduct["sizes"]>();
  for (const s of sizes) {
    const list = sizesByProduct.get(s.productId) ?? [];
    list.push({ id: s.id, sizeX10: s.sizeX10, stock: s.stock, sold: s.sold });
    sizesByProduct.set(s.productId, list);
  }

  return {
    products: rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      brand: r.brand,
      category: r.category,
      priceFcfa: r.priceFcfa,
      soldCount: r.soldCount,
      createdAt: r.createdAt.toISOString(),
      imageUrl: imageByProduct.get(r.id) ?? null,
      sizes: sizesByProduct.get(r.id) ?? [],
    })),
    lowStockThreshold: config?.lowStockThreshold ?? 2,
    reservationHours: config?.reservationHours ?? 12,
  };
}

export type ProductDetail = {
  product: CatalogProduct & { description: string | null };
  images: { url: string; label: string | null }[];
  /** Autres coloris : les fiches liées par la même fiche d'origine (duplication). */
  siblings: Pick<CatalogProduct, "id" | "slug" | "name" | "imageUrl">[];
  lowStockThreshold: number;
  reservationHours: number;
};

/** Fiche produit (en cache, même étiquette que le catalogue). `null` si absente ou non visible. */
export async function getProductDetail(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const catalog = await getCatalog();
  const product = catalog.products.find((p) => p.slug === slug);
  if (!product) return null;

  const db = getDb();
  const [[extra], images] = await Promise.all([
    db
      .select({ description: products.description, root: products.duplicatedFromId })
      .from(products)
      .where(eq(products.id, product.id)),
    db
      .select({ url: productImages.url, label: productImages.label })
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.position)),
  ]);

  // Fiches sœurs : même fiche d'origine, ou fiche d'origine elle-même.
  const rootId = extra.root ?? product.id;
  const linked = await db
    .select({ id: products.id })
    .from(products)
    .where(
      sql`(${products.id} = ${rootId} OR ${products.duplicatedFromId} = ${rootId}) AND ${products.id} <> ${product.id}`,
    );
  const linkedIds = new Set(linked.map((l) => l.id));
  const siblings = catalog.products
    .filter((p) => linkedIds.has(p.id))
    .map(({ id, slug: s, name, imageUrl }) => ({ id, slug: s, name, imageUrl }));

  return {
    product: { ...product, description: extra.description },
    images,
    siblings,
    lowStockThreshold: catalog.lowStockThreshold,
    reservationHours: catalog.reservationHours,
  };
}

/**
 * Paires réservées ENCORE VALIDES par pointure, en direct : une réservation expirée cesse de
 * compter dès son heure d'expiration (règle 4). Jamais en cache.
 */
export async function getReservedBySize(): Promise<ReservedBySize> {
  const rows = await getDb().execute<{ product_size_id: string; reserved: number }>(sql`
    SELECT oi.product_size_id, count(*)::int AS reserved
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE oi.state = 'reserved' AND oi.product_size_id IS NOT NULL
      AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
    GROUP BY oi.product_size_id`);
  return new Map(rows.rows.map((r) => [r.product_size_id, r.reserved]));
}
