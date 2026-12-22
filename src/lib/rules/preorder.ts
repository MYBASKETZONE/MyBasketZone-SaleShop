import { MAX_PHOTOS } from "./photos";
import { isValidSizeX10 } from "./sizes";

/** Délai de grâce après la fin d'une campagne (CdC §5 : 12 h, valeur non modifiable dans Paramètres). */
export const PREORDER_GRACE_HOURS = 12;
const HOUR_MS = 3_600_000;

export type CampaignStatus = "draft" | "active" | "closed";

/**
 * Phase d'une campagne, calculée à l'instant T (jamais stockée : elle change sans qu'aucune écriture ne passe).
 * - `draft` : brouillon, invisible côté client.
 * - `upcoming` : active mais pas encore commencée.
 * - `open` : réservations ouvertes.
 * - `grace` : terminée, plus de nouvelle réservation ; celles en cours vont jusqu'à leur terme (fin + 12 h).
 * - `ended` : délai de grâce passé, la liste d'achat est définitive.
 * - `closed` : clôturée par l'Administrateur.
 */
export type CampaignPhase = "draft" | "upcoming" | "open" | "grace" | "ended" | "closed";

export function campaignPhase(c: { status: CampaignStatus; startsAt: Date; endsAt: Date }, now: Date): CampaignPhase {
  if (c.status === "draft") return "draft";
  if (c.status === "closed") return "closed";
  const t = now.getTime();
  if (t < c.startsAt.getTime()) return "upcoming";
  if (t < c.endsAt.getTime()) return "open";
  if (t < c.endsAt.getTime() + PREORDER_GRACE_HOURS * HOUR_MS) return "grace";
  return "ended";
}

export const PHASE_LABEL: Record<CampaignPhase, string> = {
  draft: "Brouillon",
  upcoming: "À venir",
  open: "En cours",
  grace: "Délai de grâce",
  ended: "Terminée",
  closed: "Clôturée",
};

/** Une nouvelle réservation n'est possible que pendant la campagne. */
export function canReserve(phase: CampaignPhase): boolean {
  return phase === "open";
}

/**
 * Heure d'expiration d'une réservation de précommande : la durée habituelle, sans jamais dépasser
 * la fin de campagne + délai de grâce (CdC §5 : « au plus tard »).
 */
export function reservationExpiry(now: Date, reservationHours: number, campaignEndsAt: Date): Date {
  const standard = now.getTime() + reservationHours * HOUR_MS;
  const cap = campaignEndsAt.getTime() + PREORDER_GRACE_HOURS * HOUR_MS;
  return new Date(Math.min(standard, cap));
}

/** Paires encore réservables d'une pointure : quota − réservées (valides) − payées, jamais négatif. */
export function quotaRemaining(q: { quota: number; reserved: number; paid: number }): number {
  return Math.max(0, q.quota - q.reserved - q.paid);
}

/** « 12 j 20 h », « 20 h », « 35 min » : temps restant d'un compte à rebours de campagne, jamais négatif. */
export function countdownLabel(target: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 60_000));
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  const days = Math.floor(hours / 24);
  return days > 0 ? `${days} j ${hours % 24} h` : `${hours} h`;
}

/** Part du quota déjà prise (réservée ou payée), de 0 à 100 : remplissage des barres de la page de campagne. */
export function takenPercent(quota: number, remaining: number): number {
  if (quota <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round(((quota - remaining) / quota) * 100)));
}

/** Préfixe de l'identifiant provisoire d'un nouveau modèle (créé avec la campagne) : `new:<clé>`. */
export const NEW_MODEL_PREFIX = "new:";

export type CampaignFee = { label: string; amountFcfa: number };

/** Nouveau modèle, pas encore au catalogue : une fiche MASQUÉE, sans stock, créée avec la campagne. */
export type NewModelDraft = {
  key: string;
  name: string;
  brandId: string;
  /** Une fiche produit exige une catégorie (decisions.md, 2 déc.). */
  categoryId: string;
  /** Prix du catalogue (celui qui est barré à côté du prix de précommande). */
  salePriceFcfa: number;
  purchasePriceFcfa: number;
  /** Photos déjà envoyées au stockage (6 au plus), la première sert de vignette. */
  photos?: { url: string; publicId: string; label: string | null }[];
};

export type CampaignDraft = {
  name: string;
  startsAt: Date | null;
  endsAt: Date | null;
  terms: string;
  /** Frais prévus par paire, communs à tous les modèles de la campagne. */
  fees: CampaignFee[];
  /** Codes promo autorisés sur cette campagne (exception, CdC §6.3). */
  allowPromo: boolean;
  newModels: NewModelDraft[];
  products: {
    productId: string;
    priceFcfa: number;
    purchasePriceFcfa: number;
    /** Pointures cochées, chacune avec son quota. */
    quotas: { sizeX10: number; quota: number }[];
  }[];
};

export type CampaignDraftError =
  | "name_required"
  | "dates_required"
  | "dates_order"
  | "no_product"
  | "product_duplicate"
  | "price_invalid"
  | "purchase_invalid"
  | "no_size"
  | "size_invalid"
  | "size_duplicate"
  | "quota_invalid"
  | "fee_invalid"
  | "new_model_invalid"
  | "unknown_new_model";

export const CAMPAIGN_ERROR_TEXT: Record<CampaignDraftError, string> = {
  name_required: "Donnez un nom à la campagne.",
  dates_required: "Renseignez les dates de début et de fin.",
  dates_order: "La fin doit être après le début.",
  no_product: "Ajoutez au moins un modèle.",
  product_duplicate: "Un modèle ne peut figurer qu'une fois dans la campagne.",
  price_invalid: "Le prix spécial doit être un entier supérieur à 0.",
  purchase_invalid: "Le prix d'achat doit être un entier de 0 ou plus.",
  no_size: "Cochez au moins une pointure par modèle.",
  size_invalid: "Une pointure n'est pas valide (36 à 50, par demi-pointure).",
  size_duplicate: "Une pointure est cochée deux fois pour un même modèle.",
  quota_invalid: "Chaque pointure cochée doit avoir un quota d'au moins 1 paire.",
  fee_invalid: "Chaque frais doit avoir un libellé et un montant entier de 0 ou plus.",
  new_model_invalid: "Un nouveau modèle doit avoir un nom, une marque, une catégorie et des prix valides.",
  unknown_new_model: "Un modèle de la campagne renvoie vers un nouveau modèle qui n'existe pas.",
};

/** Mêmes règles que l'assistant en 5 étapes (decisions.md §6) : on ne continue pas sans quota pour une pointure cochée. */
export function validateCampaignDraft(d: CampaignDraft): CampaignDraftError[] {
  const errors = new Set<CampaignDraftError>();
  if (!d.name.trim()) errors.add("name_required");
  if (!d.startsAt || !d.endsAt) errors.add("dates_required");
  else if (d.endsAt.getTime() <= d.startsAt.getTime()) errors.add("dates_order");
  if (d.products.length === 0) errors.add("no_product");
  if (d.fees.some((f) => !f.label.trim() || !Number.isSafeInteger(f.amountFcfa) || f.amountFcfa < 0)) errors.add("fee_invalid");
  const keys = new Set(d.newModels.map((m) => m.key));
  for (const m of d.newModels) {
    if (
      !m.name.trim() || !m.brandId || !m.categoryId ||
      !Number.isSafeInteger(m.salePriceFcfa) || m.salePriceFcfa <= 0 ||
      !Number.isSafeInteger(m.purchasePriceFcfa) || m.purchasePriceFcfa < 0 || (m.photos?.length ?? 0) > MAX_PHOTOS
    ) errors.add("new_model_invalid");
  }
  if (keys.size !== d.newModels.length) errors.add("new_model_invalid");
  for (const p of d.products) {
    if (p.productId.startsWith(NEW_MODEL_PREFIX) && !keys.has(p.productId.slice(NEW_MODEL_PREFIX.length))) errors.add("unknown_new_model");
  }
  if (new Set(d.products.map((p) => p.productId)).size !== d.products.length) errors.add("product_duplicate");
  for (const p of d.products) {
    if (!Number.isSafeInteger(p.priceFcfa) || p.priceFcfa <= 0) errors.add("price_invalid");
    if (!Number.isSafeInteger(p.purchasePriceFcfa) || p.purchasePriceFcfa < 0) errors.add("purchase_invalid");
    if (p.quotas.length === 0) errors.add("no_size");
    if (p.quotas.some((q) => !isValidSizeX10(q.sizeX10))) errors.add("size_invalid");
    if (new Set(p.quotas.map((q) => q.sizeX10)).size !== p.quotas.length) errors.add("size_duplicate");
    if (p.quotas.some((q) => !Number.isSafeInteger(q.quota) || q.quota < 1)) errors.add("quota_invalid");
  }
  return [...errors];
}

export type BuyRow = { productId: string; productName: string; sizeX10: number; paid: number };

/**
 * Liste d'achat fournisseur : UNIQUEMENT les paires payées (les réservations non payées ne sont jamais
 * commandées, CdC §6.4). Une ligne par modèle, une colonne par pointure, totaux par ligne et par colonne.
 */
export function buyList(rows: readonly BuyRow[]): {
  sizes: number[];
  lines: { productId: string; productName: string; cells: Record<number, number>; total: number }[];
  totals: Record<number, number>;
  grand: number;
} {
  const sizes = [...new Set(rows.filter((r) => r.paid > 0).map((r) => r.sizeX10))].sort((a, b) => a - b);
  const byProduct = new Map<string, { productId: string; productName: string; cells: Record<number, number>; total: number }>();
  const totals: Record<number, number> = Object.fromEntries(sizes.map((s) => [s, 0]));
  let grand = 0;
  for (const r of rows) {
    if (r.paid <= 0) continue;
    const line = byProduct.get(r.productId) ?? { productId: r.productId, productName: r.productName, cells: {}, total: 0 };
    line.cells[r.sizeX10] = (line.cells[r.sizeX10] ?? 0) + r.paid;
    line.total += r.paid;
    byProduct.set(r.productId, line);
    totals[r.sizeX10] += r.paid;
    grand += r.paid;
  }
  return { sizes, lines: [...byProduct.values()].sort((a, b) => a.productName.localeCompare(b.productName, "fr")), totals, grand };
}

export type ArrivalGap = { kind: "ok" | "surplus" | "missing"; gap: number; label: string; effect: string };

/**
 * Écart entre les paires payées (attendues) et reçues pour une pointure (maquette Précommandes) :
 * égal → les commandes passent « Arrivée en boutique » ; surplus → remis en vente au prix de la campagne ;
 * manquant → clients à contacter sur WhatsApp (échange ou annulation).
 */
export function arrivalGap(expected: number, received: number): ArrivalGap {
  const gap = received - expected;
  if (gap === 0) return { kind: "ok", gap, label: "OK", effect: `${expected} commande(s) → « Arrivée en boutique »` };
  if (gap > 0) return { kind: "surplus", gap, label: `+${gap} surplus`, effect: "Le surplus est remis en vente au prix de la campagne" };
  return { kind: "missing", gap, label: `${gap} manquante(s)`, effect: "Client(s) à contacter sur WhatsApp : échange ou annulation" };
}

/** Prix de revient par paire d'un modèle de campagne : prix d'achat + frais prévus. */
export function campaignUnitCost(purchasePriceFcfa: number, fees: readonly CampaignFee[]): number {
  return purchasePriceFcfa + fees.reduce((n, f) => n + f.amountFcfa, 0);
}
