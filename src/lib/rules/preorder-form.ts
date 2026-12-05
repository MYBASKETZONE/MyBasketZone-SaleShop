import { formatFcfa } from "./money";
import {
  type CampaignDraft,
  type CampaignDraftError,
  type NewModelDraft,
  NEW_MODEL_PREFIX,
  validateCampaignDraft,
} from "./preorder";
import { formatSize } from "./sizes";

/** Le Bénin est à UTC+1 toute l'année, sans heure d'été (règle 10 : Africa/Porto-Novo). */
const BENIN_OFFSET_MS = 3_600_000;

/** « 2026-12-10T08:00 » (champ datetime-local, heure du Bénin) → instant UTC ; `null` si invalide. */
export function parseLocalDateTime(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi) - BENIN_OFFSET_MS;
  const date = new Date(ms);
  // Refuse « 31 février » : la date relue doit être celle saisie.
  const back = new Date(ms + BENIN_OFFSET_MS);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return date;
}

/** Instant UTC → valeur d'un champ datetime-local en heure du Bénin. */
export function formatLocalInput(date: Date): string {
  return new Date(date.getTime() + BENIN_OFFSET_MS).toISOString().slice(0, 16);
}

export type WizardModel = {
  /** Identifiant d'un produit du catalogue, ou `new:<clé>` pour un nouveau modèle. */
  id: string;
  name: string;
  brand: string;
  /** Prix du catalogue (barré côté client), pour information. */
  salePriceFcfa: number;
  priceText: string;
  purchaseText: string;
  /** Pointures cochées → quota saisi (texte, vide tant que non rempli). */
  sizes: Record<number, string>;
};

export type WizardState = {
  name: string;
  models: WizardModel[];
  newModels: NewModelDraft[];
  fees: { label: string; amountText: string }[];
  startText: string;
  endText: string;
  allowPromo: boolean;
};

export const EMPTY_WIZARD: WizardState = { name: "", models: [], newModels: [], fees: [{ label: "", amountText: "" }], startText: "", endText: "", allowPromo: false };

const int = (text: string): number => (/^\d{1,9}$/.test(text.replace(/[\s  ]/g, "")) ? Number(text.replace(/[\s  ]/g, "")) : Number.NaN);

/** Formulaire → brouillon de campagne. Les lignes de frais vides sont ignorées ; un quota illisible reste invalide (NaN). */
export function toDraft(s: WizardState): CampaignDraft {
  return {
    name: s.name,
    startsAt: parseLocalDateTime(s.startText),
    endsAt: parseLocalDateTime(s.endText),
    terms: "",
    fees: s.fees.filter((f) => f.label.trim() !== "" || f.amountText.trim() !== "").map((f) => ({ label: f.label, amountFcfa: int(f.amountText) })),
    allowPromo: s.allowPromo,
    newModels: s.newModels,
    products: s.models.map((m) => ({
      productId: m.id,
      priceFcfa: int(m.priceText),
      purchasePriceFcfa: int(m.purchaseText),
      quotas: Object.entries(m.sizes).map(([size, text]) => ({ sizeX10: Number(size), quota: int(text) })),
    })),
  };
}

export const WIZARD_STEPS = ["Produits", "Frais", "Dates", "Quotas", "Options"] as const;

const STEP_ERRORS: Record<number, CampaignDraftError[]> = {
  1: ["name_required", "no_product", "product_duplicate", "price_invalid", "purchase_invalid", "new_model_invalid", "unknown_new_model"],
  2: ["fee_invalid"],
  3: ["dates_required", "dates_order"],
  4: ["no_size", "size_invalid", "size_duplicate", "quota_invalid"],
  5: [],
};

/** Erreurs qui bloquent le passage à l'étape suivante (on ne continue pas sans quota pour une pointure cochée). */
export function stepErrors(step: number, s: WizardState): CampaignDraftError[] {
  const wanted = STEP_ERRORS[step] ?? [];
  return validateCampaignDraft(toDraft(s)).filter((e) => wanted.includes(e));
}

export function totalQuota(m: WizardModel): number {
  return Object.values(m.sizes).reduce((n, t) => n + (Number.isFinite(int(t)) ? int(t) : 0), 0);
}

/** Texte d'annonce à coller dans le statut WhatsApp, Instagram ou TikTok (maquette : « Annonce de lancement »). */
export function announcementText(c: {
  name: string;
  models: { name: string; priceFcfa: number }[];
  startsAt: Date;
  endsAt: Date;
  link: string;
}): string {
  const day = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Porto-Novo" });
  return [
    `Précommande ${c.name}`,
    "",
    ...c.models.map((m) => `• ${m.name} : ${formatFcfa(m.priceFcfa)}`),
    "",
    `Réservations du ${day.format(c.startsAt)} au ${day.format(c.endsAt)}.`,
    "Quantités limitées, par pointure. Réservation de 12 h, paiement sur WhatsApp.",
    `Je réserve : ${c.link}`,
  ].join("\n");
}

const str = (v: unknown, max = 200): v is string => typeof v === "string" && v.length <= max;

/**
 * Relit un formulaire reçu du navigateur (entrée non fiable) : forme stricte, tailles bornées, rien d'autre
 * ne passe. Le contenu est ensuite validé par `validateCampaignDraft`.
 */
export function parseWizardState(input: unknown): WizardState | null {
  if (typeof input !== "object" || input === null) return null;
  const o = input as Record<string, unknown>;
  if (!str(o.name) || !str(o.startText, 40) || !str(o.endText, 40) || typeof o.allowPromo !== "boolean") return null;
  if (!Array.isArray(o.models) || o.models.length > 20 || !Array.isArray(o.newModels) || o.newModels.length > 20 || !Array.isArray(o.fees) || o.fees.length > 20) return null;
  const models: WizardModel[] = [];
  for (const m of o.models) {
    if (typeof m !== "object" || m === null) return null;
    const x = m as Record<string, unknown>;
    if (!str(x.id, 80) || !str(x.name) || !str(x.brand) || typeof x.salePriceFcfa !== "number" || !str(x.priceText, 20) || !str(x.purchaseText, 20)) return null;
    if (typeof x.sizes !== "object" || x.sizes === null) return null;
    const sizes: Record<number, string> = {};
    for (const [k, v] of Object.entries(x.sizes)) {
      if (!/^\d{3}$/.test(k) || !str(v, 20)) return null;
      sizes[Number(k)] = v;
    }
    models.push({ id: x.id, name: x.name, brand: x.brand, salePriceFcfa: x.salePriceFcfa, priceText: x.priceText, purchaseText: x.purchaseText, sizes });
  }
  const newModels: NewModelDraft[] = [];
  for (const m of o.newModels) {
    if (typeof m !== "object" || m === null) return null;
    const x = m as Record<string, unknown>;
    if (!str(x.key, 40) || !str(x.name) || !str(x.brandId, 80) || !str(x.categoryId, 80) || typeof x.salePriceFcfa !== "number" || typeof x.purchasePriceFcfa !== "number") return null;
    const photos: NonNullable<NewModelDraft["photos"]> = [];
    if (x.photos !== undefined) {
      if (!Array.isArray(x.photos) || x.photos.length > 6) return null;
      for (const p of x.photos) {
        const ph = p as Record<string, unknown> | null;
        if (!ph || !str(ph.url, 500) || !str(ph.publicId, 200) || !(ph.label === null || str(ph.label, 40))) return null;
        photos.push({ url: ph.url, publicId: ph.publicId, label: ph.label });
      }
    }
    newModels.push({ key: x.key, name: x.name, brandId: x.brandId, categoryId: x.categoryId, salePriceFcfa: x.salePriceFcfa, purchasePriceFcfa: x.purchasePriceFcfa, ...(photos.length ? { photos } : {}) });
  }
  const fees: WizardState["fees"] = [];
  for (const f of o.fees) {
    if (typeof f !== "object" || f === null) return null;
    const x = f as Record<string, unknown>;
    if (!str(x.label) || !str(x.amountText, 20)) return null;
    fees.push({ label: x.label, amountText: x.amountText });
  }
  return { name: o.name, models, newModels, fees, startText: o.startText, endText: o.endText, allowPromo: o.allowPromo };
}

export { formatSize, NEW_MODEL_PREFIX };
