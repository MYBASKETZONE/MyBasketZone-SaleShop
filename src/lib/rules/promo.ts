/** Codes promo (CdC §6.3, decisions.md §7) : règles pures. La base fournit les faits, ces fonctions décident. */

export type PromoType = "fixed" | "percent";
export const PERCENT_MAX = 90;
export const FIXED_MIN_FCFA = 500;
const BENIN_OFFSET_MS = 3_600_000;

export type PromoCode = {
  id: string;
  code: string;
  type: PromoType;
  value: number;
  startsAt: Date | null;
  /** Exclusif : le code ne vaut plus à partir de cet instant. */
  endsAt: Date | null;
  maxUses: number | null;
  /** Utilisations consommées + réservées par des commandes encore valides. */
  uses: number;
  isActive: boolean;
  oneUsePerPhone: boolean;
  allowOnPreorder: boolean;
  /** Vide = tous les produits. */
  productIds: string[];
};

/** « zone 10 » → « ZONE10 » : majuscules, lettres et chiffres seulement. */
export function normalizeCode(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
}

/** Remise sur UNE paire, en FCFA entiers, jamais au-delà de son prix. */
export function promoDiscount(code: Pick<PromoCode, "type" | "value">, priceFcfa: number): number {
  const raw = code.type === "percent" ? Math.round((priceFcfa * code.value) / 100) : code.value;
  return Math.max(0, Math.min(raw, priceFcfa));
}

export type PromoStatus = "active" | "scheduled" | "expired" | "exhausted" | "stopped";
export const PROMO_STATUS_LABEL: Record<PromoStatus, string> = {
  active: "Actif",
  scheduled: "Programmé",
  expired: "Expiré",
  exhausted: "Épuisé",
  stopped: "Désactivé",
};

export function promoStatus(c: Pick<PromoCode, "isActive" | "startsAt" | "endsAt" | "maxUses" | "uses">, now: Date): PromoStatus {
  if (!c.isActive) return "stopped";
  if (c.maxUses !== null && c.uses >= c.maxUses) return "exhausted";
  if (c.startsAt && now.getTime() < c.startsAt.getTime()) return "scheduled";
  if (c.endsAt && now.getTime() >= c.endsAt.getTime()) return "expired";
  return "active";
}

export type PromoLine = {
  /** Identifiant de la ligne (panier ou commande en cours). */
  key: string;
  productId: string;
  priceFcfa: number;
  /** Précommande : la campagne autorise-t-elle les codes ? `null` pour une paire en stock. */
  preorder: { campaignAllowsPromo: boolean } | null;
};

export type PromoRefusal = "unknown" | "stopped" | "scheduled" | "expired" | "exhausted" | "already_used" | "no_eligible_pair" | "preorder_forbidden";

export const PROMO_MESSAGES: Record<PromoRefusal, string> = {
  unknown: "Ce code n’existe pas.",
  stopped: "Ce code n’est plus actif.",
  scheduled: "Ce code n’est pas encore valable.",
  expired: "Ce code a expiré.",
  exhausted: "Ce code a atteint son nombre maximum d’utilisations.",
  already_used: "Ce code a déjà été utilisé avec ce numéro.",
  no_eligible_pair: "Ce code ne s’applique à aucune paire de votre panier.",
  preorder_forbidden: "Ce code ne se cumule pas avec un prix de précommande.",
};

/**
 * Une paire est éligible si le code vise son produit (ou tous les produits). En précommande, il faut en plus une
 * DOUBLE autorisation : celle du code et celle de la campagne (CdC §6.3 : « sauf autorisation explicite »).
 */
export function isEligible(code: Pick<PromoCode, "productIds" | "allowOnPreorder">, line: PromoLine): boolean {
  if (code.productIds.length > 0 && !code.productIds.includes(line.productId)) return false;
  if (line.preorder) return code.allowOnPreorder && line.preorder.campaignAllowsPromo;
  return true;
}

export type PromoEvaluation =
  | { ok: true; targetKey: string; discountFcfa: number; choices: { key: string; discountFcfa: number }[] }
  | { ok: false; reason: PromoRefusal };

/**
 * Applique un code à un panier : UNE seule paire remisée. Sans choix du client (ou si son choix n'est plus
 * éligible), la paire qui donne la plus forte remise.
 */
export function evaluatePromo(code: PromoCode | null, lines: readonly PromoLine[], now: Date, wantedKey?: string | null): PromoEvaluation {
  if (!code) return { ok: false, reason: "unknown" };
  const status = promoStatus(code, now);
  if (status !== "active") return { ok: false, reason: status };
  const choices = lines.filter((l) => isEligible(code, l)).map((l) => ({ key: l.key, discountFcfa: promoDiscount(code, l.priceFcfa) })).filter((c) => c.discountFcfa > 0);
  if (choices.length === 0) {
    const blockedByPreorder = lines.some((l) => l.preorder && (code.productIds.length === 0 || code.productIds.includes(l.productId)));
    return { ok: false, reason: blockedByPreorder ? "preorder_forbidden" : "no_eligible_pair" };
  }
  const best = choices.reduce((a, b) => (b.discountFcfa > a.discountFcfa ? b : a));
  const target = choices.find((c) => c.key === wantedKey) ?? best;
  return { ok: true, targetKey: target.key, discountFcfa: target.discountFcfa, choices };
}

export type PromoForm = {
  code: string;
  type: PromoType;
  valueText: string;
  /** « AAAA-MM-JJ », jours du Bénin ; le dernier jour est inclus. */
  startDay: string;
  endDay: string;
  maxText: string;
  productIds: string[];
  allowOnPreorder: boolean;
  oneUsePerPhone: boolean;
};

export type PromoValues = Pick<PromoCode, "code" | "type" | "value" | "startsAt" | "endsAt" | "maxUses" | "oneUsePerPhone" | "allowOnPreorder" | "productIds">;
export type PromoFormCheck = { ok: true; values: PromoValues } | { ok: false; errors: Partial<Record<keyof PromoForm, string>> };

/** Début d'un jour du Bénin (UTC+1), ou null si la date est impossible. */
export function beninDayStart(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, d));
  if (utc.getUTCMonth() !== mo - 1 || utc.getUTCDate() !== d) return null;
  return new Date(utc.getTime() - BENIN_OFFSET_MS);
}

const int = (t: string) => (/^\d{1,9}$/.test(t.replace(/[\s  ]/g, "")) ? Number(t.replace(/[\s  ]/g, "")) : Number.NaN);

export function validatePromoForm(f: PromoForm): PromoFormCheck {
  const errors: Partial<Record<keyof PromoForm, string>> = {};
  const code = normalizeCode(f.code);
  if (code.length < 3) errors.code = "Au moins 3 lettres ou chiffres, sans espace.";
  const value = int(f.valueText);
  if (f.type === "percent") {
    if (!(value >= 1 && value <= PERCENT_MAX)) errors.valueText = `Entre 1 et ${PERCENT_MAX} %.`;
  } else if (f.type === "fixed") {
    if (!(value >= FIXED_MIN_FCFA)) errors.valueText = `Au moins ${FIXED_MIN_FCFA} FCFA.`;
  } else errors.type = "Type de remise inconnu.";
  const start = beninDayStart(f.startDay);
  const end = beninDayStart(f.endDay);
  if (!start) errors.startDay = "Date de début requise.";
  if (!end) errors.endDay = "Date de fin requise.";
  else if (start && end.getTime() < start.getTime()) errors.endDay = "La fin ne peut pas précéder le début.";
  const max = int(f.maxText);
  if (!(max >= 1 && max <= 100_000)) errors.maxText = "Un entier d’au moins 1.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      code,
      type: f.type,
      value,
      startsAt: start,
      endsAt: new Date(end!.getTime() + 86_400_000),
      maxUses: max,
      oneUsePerPhone: f.oneUsePerPhone,
      allowOnPreorder: f.allowOnPreorder,
      productIds: [...new Set(f.productIds)],
    },
  };
}

/** Code aléatoire lisible (sans 0/O ni 1/I). */
export function generatePromoCode(random: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "MBZ" + Array.from({ length: 5 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
}
