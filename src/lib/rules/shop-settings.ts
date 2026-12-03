import { parseBeninPhone } from "./phone";

/** Limite du texte des moyens de paiement (il est collé dans un message WhatsApp). */
export const PAYMENT_TEXT_MAX = 1000;

export type ShopForm = { whatsapp: string; paymentInstructions: string };
export type ShopValues = { whatsappE164: string | null; paymentInstructions: string | null };

export type ShopCheck =
  | { ok: true; values: ShopValues }
  | { ok: false; errors: Partial<Record<keyof ShopForm, string>> };

/** Numéro de la boutique : vide (WhatsApp désactivé) ou numéro béninois valide ; texte de paiement borné. */
export function validateShopForm(form: ShopForm): ShopCheck {
  const errors: Partial<Record<keyof ShopForm, string>> = {};
  let whatsappE164: string | null = null;
  if (form.whatsapp.trim() !== "") {
    const phone = parseBeninPhone(form.whatsapp);
    if (phone.ok) whatsappE164 = phone.e164;
    else errors.whatsapp = phone.message;
  }
  const payment = form.paymentInstructions.replace(/\r\n/g, "\n").trim();
  if (payment.length > PAYMENT_TEXT_MAX) errors.paymentInstructions = `Le texte est trop long (${PAYMENT_TEXT_MAX} caractères au plus).`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { whatsappE164, paymentInstructions: payment === "" ? null : payment } };
}

export type RuleKey = "reservationHours" | "maxReservedPairsPerPhone" | "maxOrdersPerDevice24h" | "suspectAfterExpirations" | "lowStockThreshold";
export type RuleValues = Record<RuleKey, number>;

export const RULE_FIELDS: readonly { key: RuleKey; label: string; hint: string; min: number; max: number; unit: string; default: number }[] = [
  { key: "reservationHours", label: "Durée de réservation", hint: "Vente classique et précommande, temps de réponse inclus", min: 1, max: 48, unit: "h", default: 12 },
  { key: "maxReservedPairsPerPhone", label: "Paires réservées par numéro", hint: "Réservations actives (non payées, non expirées) au total", min: 1, max: 10, unit: "", default: 3 },
  { key: "maxOrdersPerDevice24h", label: "Commandes par appareil sur 24 h", hint: "Limite l'abus depuis un même téléphone", min: 1, max: 10, unit: "", default: 3 },
  { key: "suspectAfterExpirations", label: "Réservations expirées avant signalement", hint: "Un numéro qui réserve sans jamais payer est signalé", min: 1, max: 10, unit: "", default: 2 },
  { key: "lowStockThreshold", label: "Seuil de stock bas", hint: "« Plus que N » côté client, alerte au personnel", min: 0, max: 10, unit: "paire(s)", default: 2 },
];

export const DEFAULT_RULES: RuleValues = Object.fromEntries(RULE_FIELDS.map((f) => [f.key, f.default])) as RuleValues;

export type RuleCheck = { ok: true; values: RuleValues } | { ok: false; message: string };

/** Valeurs entières dans les bornes du formulaire (mêmes bornes que les CHECK de la base, en plus strict). */
export function validateRules(input: Record<string, unknown>): RuleCheck {
  const values = {} as RuleValues;
  for (const f of RULE_FIELDS) {
    const v = input[f.key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < f.min || v > f.max) {
      return { ok: false, message: `« ${f.label} » doit être un entier entre ${f.min} et ${f.max}.` };
    }
    values[f.key] = v;
  }
  return { ok: true, values };
}
