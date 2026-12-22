import { eq, inArray, sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { createProduct } from "@/db/queries/products";
import { auditLog, preorderCampaignFees, preorderCampaignProducts, preorderCampaigns, preorderQuotas, products } from "@/db/schema";
import {
  type BuyRow,
  type CampaignDraft,
  type CampaignDraftError,
  type CampaignStatus,
  buyList,
  campaignPhase,
  type CampaignPhase,
  NEW_MODEL_PREFIX,
  quotaRemaining,
  validateCampaignDraft,
} from "@/lib/rules/preorder";
import { slugify } from "@/lib/rules/product";

type Client = Db | TxClient;

export type CampaignWriteResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; reason: "invalid" | "unknown_product" | "unknown_reference" | "not_found" | "bad_transition"; details?: CampaignDraftError[] };

async function uniqueSlug(tx: TxClient, name: string): Promise<string> {
  const base = slugify(name) || "campagne";
  const taken = await tx
    .select({ slug: preorderCampaigns.slug })
    .from(preorderCampaigns)
    .where(sql`${preorderCampaigns.slug} = ${base} OR ${preorderCampaigns.slug} LIKE ${base + "-%"}`);
  const used = new Set(taken.map((t) => t.slug));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

/**
 * Crée une campagne en BROUILLON (invisible côté client) avec ses modèles, leur prix spécial et leurs quotas
 * par pointure. La publication est une étape distincte (`setCampaignStatus`). Les modèles sont des produits
 * existants et non archivés ; la création d'un nouveau modèle masqué viendra avec l'assistant.
 */
export async function createCampaign(tx: TxClient, actorId: string, draft: CampaignDraft): Promise<CampaignWriteResult<{ id: string; slug: string }>> {
  const errors = validateCampaignDraft(draft);
  if (errors.length > 0) return { ok: false, reason: "invalid", details: errors };

  const existingIds = draft.products.map((p) => p.productId).filter((id) => !id.startsWith(NEW_MODEL_PREFIX));
  if (existingIds.length > 0) {
    const live = await tx
      .select({ id: products.id })
      .from(products)
      .where(sql`${inArray(products.id, existingIds)} AND ${products.archivedAt} IS NULL`);
    if (live.length !== existingIds.length) return { ok: false, reason: "unknown_product" };
  }

  // Nouveaux modèles : fiches MASQUÉES, sans stock ni photo, avec leur catégorie (decisions.md, 2 déc.).
  const created = new Map<string, string>();
  for (const m of draft.newModels) {
    const r = await createProduct(tx, actorId, {
      requestedHidden: true,
      images: m.photos ?? [],
      draft: { name: m.name, brandId: m.brandId, categoryId: m.categoryId, salePriceFcfa: m.salePriceFcfa, purchasePriceFcfa: m.purchasePriceFcfa, fees: [], sizes: [] },
    });
    if (!r.ok) return { ok: false, reason: r.reason === "unknown_reference" ? "unknown_reference" : "invalid" };
    created.set(`${NEW_MODEL_PREFIX}${m.key}`, r.id);
  }

  const slug = await uniqueSlug(tx, draft.name);
  const [campaign] = await tx
    .insert(preorderCampaigns)
    .values({
      name: draft.name.trim(),
      slug,
      startsAt: draft.startsAt!,
      endsAt: draft.endsAt!,
      status: "draft",
      terms: draft.terms.trim() || null,
      allowPromo: draft.allowPromo,
      createdBy: actorId,
    })
    .returning({ id: preorderCampaigns.id });

  if (draft.fees.length > 0) {
    await tx.insert(preorderCampaignFees).values(draft.fees.map((f) => ({ campaignId: campaign.id, label: f.label.trim(), amountFcfa: f.amountFcfa })));
  }
  for (const p of draft.products) {
    const [cp] = await tx
      .insert(preorderCampaignProducts)
      .values({ campaignId: campaign.id, productId: created.get(p.productId) ?? p.productId, priceFcfa: p.priceFcfa, purchasePriceFcfa: p.purchasePriceFcfa })
      .returning({ id: preorderCampaignProducts.id });
    await tx.insert(preorderQuotas).values(p.quotas.map((q) => ({ campaignProductId: cp.id, sizeX10: q.sizeX10, quota: q.quota })));
  }
  await tx.insert(auditLog).values({
    actorId,
    action: "campaign.create",
    entityType: "campaign",
    entityId: campaign.id,
    diff: { name: draft.name.trim(), models: draft.products.length, newModels: draft.newModels.length, allowPromo: draft.allowPromo, pairs: draft.products.reduce((n, p) => n + p.quotas.reduce((m, q) => m + q.quota, 0), 0) },
  });
  return { ok: true, id: campaign.id, slug };
}

const TRANSITIONS: Record<CampaignStatus, CampaignStatus[]> = { draft: ["active"], active: ["closed"], closed: [] };

/** Publie un brouillon ou clôture une campagne (jamais de retour en arrière : les réservations existent). */
export async function setCampaignStatus(tx: TxClient, actorId: string, id: string, next: CampaignStatus): Promise<CampaignWriteResult> {
  const [row] = await tx.execute<{ status: CampaignStatus }>(sql`SELECT status FROM preorder_campaigns WHERE id = ${id} FOR UPDATE`).then((r) => r.rows);
  if (!row) return { ok: false, reason: "not_found" };
  if (!TRANSITIONS[row.status].includes(next)) return { ok: false, reason: "bad_transition" };
  await tx.update(preorderCampaigns).set({ status: next }).where(eq(preorderCampaigns.id, id));
  await tx.insert(auditLog).values({ actorId, action: `campaign.${next === "active" ? "publish" : "close"}`, entityType: "campaign", entityId: id, diff: { from: row.status, to: next } });
  return { ok: true };
}

/** Paires de ces quotas réservées (non payées, non expirées) et payées. */
const COUNTS_SQL = sql`
  (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.quota_id = q.id AND oi.state = 'reserved' AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()) AS reserved,
  (SELECT count(*)::int FROM order_items oi WHERE oi.quota_id = q.id AND oi.state = 'sold') AS paid`;

export type QuotaLine = {
  quotaId: string;
  campaignProductId: string;
  productId: string;
  productName: string;
  sizeX10: number;
  quota: number;
  received: number;
  reserved: number;
  paid: number;
  remaining: number;
  priceFcfa: number;
  purchasePriceFcfa: number;
};

/** Quotas d'une campagne avec réservées / payées / restantes, en direct. */
export async function getCampaignQuotas(client: Client, campaignId: string): Promise<QuotaLine[]> {
  const r = await (client as Db).execute<{
    id: string; cp_id: string; product_id: string; name: string; size_x10: number; quota: number; received: number;
    reserved: number; paid: number; price: number; purchase: number;
  }>(sql`
    SELECT q.id, cp.id AS cp_id, cp.product_id, p.name, q.size_x10, q.quota, q.received,
           cp.price_fcfa AS price, cp.purchase_price_fcfa AS purchase, ${COUNTS_SQL}
    FROM preorder_quotas q
    JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
    JOIN products p ON p.id = cp.product_id
    WHERE cp.campaign_id = ${campaignId}
    ORDER BY p.name, q.size_x10`);
  return r.rows.map((x) => ({
    quotaId: x.id,
    campaignProductId: x.cp_id,
    productId: x.product_id,
    productName: x.name,
    sizeX10: x.size_x10,
    quota: x.quota,
    received: x.received,
    reserved: x.reserved,
    paid: x.paid,
    remaining: quotaRemaining({ quota: x.quota, reserved: x.reserved, paid: x.paid }),
    priceFcfa: x.price,
    purchasePriceFcfa: x.purchase,
  }));
}

/** Liste d'achat fournisseur : uniquement les paires PAYÉES (CdC §6.4). */
export async function getBuyList(client: Client, campaignId: string) {
  const quotas = await getCampaignQuotas(client, campaignId);
  const rows: BuyRow[] = quotas.map((q) => ({ productId: q.productId, productName: q.productName, sizeX10: q.sizeX10, paid: q.paid }));
  return buyList(rows);
}

export type CampaignSummary = {
  id: string;
  name: string;
  slug: string;
  status: CampaignStatus;
  phase: CampaignPhase;
  startsAt: string;
  endsAt: string;
  models: number;
  modelNames: string[];
  quota: number;
  reserved: number;
  paid: number;
  remaining: number;
  /** Chiffre d'affaires prévu : paires payées × prix de la campagne. */
  expectedRevenueFcfa: number;
};

/** Campagnes les plus récentes d'abord, avec leurs totaux. */
export async function listCampaigns(client: Client, now: Date): Promise<CampaignSummary[]> {
  const camps = await (client as Db).select().from(preorderCampaigns).orderBy(sql`${preorderCampaigns.startsAt} DESC`);
  const out: CampaignSummary[] = [];
  for (const c of camps) {
    const q = await getCampaignQuotas(client, c.id);
    out.push({
      id: c.id,
      name: c.name,
      slug: c.slug,
      status: c.status,
      phase: campaignPhase({ status: c.status, startsAt: c.startsAt, endsAt: c.endsAt }, now),
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
      models: new Set(q.map((x) => x.productId)).size,
      modelNames: [...new Set(q.map((x) => x.productName))],
      quota: q.reduce((n, x) => n + x.quota, 0),
      reserved: q.reduce((n, x) => n + x.reserved, 0),
      paid: q.reduce((n, x) => n + x.paid, 0),
      remaining: q.reduce((n, x) => n + x.remaining, 0),
      expectedRevenueFcfa: q.reduce((n, x) => n + x.paid * x.priceFcfa, 0),
    });
  }
  return out;
}


export type CampaignDetail = {
  id: string;
  name: string;
  slug: string;
  status: CampaignStatus;
  phase: CampaignPhase;
  startsAt: string;
  endsAt: string;
  terms: string | null;
  allowPromo: boolean;
  fees: { label: string; amountFcfa: number }[];
  quotas: QuotaLine[];
};

export async function getCampaignDetail(client: Client, id: string, now: Date): Promise<CampaignDetail | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const [c] = await (client as Db).select().from(preorderCampaigns).where(eq(preorderCampaigns.id, id));
  if (!c) return null;
  const fees = await (client as Db).select().from(preorderCampaignFees).where(eq(preorderCampaignFees.campaignId, id));
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    status: c.status,
    phase: campaignPhase({ status: c.status, startsAt: c.startsAt, endsAt: c.endsAt }, now),
    startsAt: c.startsAt.toISOString(),
    endsAt: c.endsAt.toISOString(),
    terms: c.terms,
    allowPromo: c.allowPromo,
    fees: fees.map((f) => ({ label: f.label, amountFcfa: f.amountFcfa })),
    quotas: await getCampaignQuotas(client, id),
  };
}

export type CatalogModel = { id: string; name: string; brand: string; category: string; salePriceFcfa: number; purchasePriceFcfa: number };

/** Modèles du catalogue proposables dans une campagne (non archivés), pour la recherche de l'assistant. */
export async function listCampaignModels(client: Client): Promise<CatalogModel[]> {
  const r = await (client as Db).execute<{ id: string; name: string; brand: string; category: string; sale: number; purchase: number }>(sql`
    SELECT p.id, p.name, b.name AS brand, c.name AS category, p.sale_price_fcfa AS sale, p.purchase_price_fcfa AS purchase
    FROM products p JOIN brands b ON b.id = p.brand_id JOIN categories c ON c.id = p.category_id
    WHERE p.archived_at IS NULL
    ORDER BY b.name, p.name`);
  return r.rows.map((x) => ({ id: x.id, name: x.name, brand: x.brand, category: x.category, salePriceFcfa: x.sale, purchasePriceFcfa: x.purchase }));
}

export type PublicCampaign = {
  id: string;
  name: string;
  slug: string;
  phase: CampaignPhase;
  startsAt: string;
  endsAt: string;
  /** Exception : un code promo peut s'appliquer sur cette campagne. */
  allowPromo: boolean;
  models: {
    productId: string;
    name: string;
    brand: string;
    imageUrl: string | null;
    priceFcfa: number;
    /** Prix du catalogue, affiché barré. */
    regularPriceFcfa: number;
    sizes: { quotaId: string; sizeX10: number; quota: number; remaining: number }[];
  }[];
};

/**
 * Campagne telle que la voit un client, par son adresse. Jamais en cache : les quotas restants changent à chaque
 * réservation (une réservation expirée cesse de compter dès son heure). Un brouillon n'existe pas pour le client.
 */
export async function getPublicCampaign(client: Client, slug: string, now: Date): Promise<PublicCampaign | null> {
  const [c] = await (client as Db).select().from(preorderCampaigns).where(eq(preorderCampaigns.slug, slug));
  if (!c || c.status === "draft") return null;
  const lines = await getCampaignQuotas(client, c.id);
  const meta = await (client as Db).execute<{ product_id: string; brand: string; regular: number; image: string | null }>(sql`
    SELECT cp.product_id, b.name AS brand, p.sale_price_fcfa AS regular,
           (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image
    FROM preorder_campaign_products cp JOIN products p ON p.id = cp.product_id JOIN brands b ON b.id = p.brand_id
    WHERE cp.campaign_id = ${c.id}`);
  const info = new Map(meta.rows.map((m) => [m.product_id, m]));
  const models = new Map<string, PublicCampaign["models"][number]>();
  for (const l of lines) {
    const m = info.get(l.productId);
    const model = models.get(l.productId) ?? {
      productId: l.productId,
      name: l.productName,
      brand: m?.brand ?? "",
      imageUrl: m?.image ?? null,
      priceFcfa: l.priceFcfa,
      regularPriceFcfa: m?.regular ?? l.priceFcfa,
      sizes: [],
    };
    model.sizes.push({ quotaId: l.quotaId, sizeX10: l.sizeX10, quota: l.quota, remaining: l.remaining });
    models.set(l.productId, model);
  }
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    phase: campaignPhase({ status: c.status, startsAt: c.startsAt, endsAt: c.endsAt }, now),
    startsAt: c.startsAt.toISOString(),
    endsAt: c.endsAt.toISOString(),
    allowPromo: c.allowPromo,
    models: [...models.values()],
  };
}

/** Toutes les campagnes publiées (jamais les brouillons), la fin la plus proche d'abord : accueil et liste client. */
export async function listPublicCampaigns(client: Client, now: Date): Promise<PublicCampaign[]> {
  const rows = await (client as Db)
    .select({ slug: preorderCampaigns.slug })
    .from(preorderCampaigns)
    .where(sql`${preorderCampaigns.status} <> 'draft'`)
    .orderBy(preorderCampaigns.endsAt);
  const out: PublicCampaign[] = [];
  for (const r of rows) {
    const campaign = await getPublicCampaign(client, r.slug, now);
    if (campaign) out.push(campaign);
  }
  return out;
}

/** Modèles réservables en précommande en ce moment : étiquette « Précommande » des cartes du catalogue. */
export async function getPreorderProductIds(client: Client): Promise<Set<string>> {
  const r = await (client as Db).execute<{ product_id: string }>(sql`
    SELECT DISTINCT cp.product_id
    FROM preorder_campaign_products cp JOIN preorder_campaigns c ON c.id = cp.campaign_id
    WHERE c.status = 'active' AND c.starts_at <= clock_timestamp() AND c.ends_at > clock_timestamp()`);
  return new Set(r.rows.map((x) => x.product_id));
}
