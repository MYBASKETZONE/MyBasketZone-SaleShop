import { parseBeninPhone } from "./phone";

/** Saisies hors plateforme (decisions.md §5, CdC §6.6). Règles pures : le serveur les revérifie à chaque saisie. */

export type SaleChannel = "whatsapp" | "instagram" | "shop";
export const CHANNELS: readonly SaleChannel[] = ["whatsapp", "instagram", "shop"];
export const CHANNEL_LABELS: Record<SaleChannel, string> = { whatsapp: "WhatsApp", instagram: "Instagram", shop: "Boutique" };

export const MAX_FEE_LINES = 5;
const MAX_AMOUNT_FCFA = 100_000_000;
export const MAX_NOTE_LENGTH = 300;
const MAX_LABEL_LENGTH = 60;

/** « 65 000 », « 65000 FCFA » → 65000 ; vide, négatif ou décimal → null. Montants entiers (règle 1). */
export function parseFcfa(text: string): number | null {
  const digits = text.replace(/[\s\u00a0\u202f]|FCFA/gi, "");
  if (!/^\d{1,9}$/.test(digits)) return null;
  const n = Number(digits);
  return n <= MAX_AMOUNT_FCFA ? n : null;
}

/** Chiffre d'affaires et bénéfice d'une vente hors plateforme : les frais payés par la boutique ne touchent que le bénéfice. */
export function offplatformLedger(sale: { pricePaidFcfa: number; unitCostFcfa: number; feesFcfa: number }): { revenueDeltaFcfa: number; profitDeltaFcfa: number } {
  return { revenueDeltaFcfa: sale.pricePaidFcfa, profitDeltaFcfa: sale.pricePaidFcfa - sale.unitCostFcfa - sale.feesFcfa };
}

export type CorrectionScope = "both" | "profit";
export type CorrectionSign = "plus" | "minus";

/** Correction financière : sans effet sur le stock ; « bénéfice seulement » laisse le chiffre d'affaires intact (coût oublié). */
export function correctionLedger(c: { sign: CorrectionSign; amountFcfa: number; scope: CorrectionScope }): { revenueDeltaFcfa: number; profitDeltaFcfa: number } {
  const signed = c.sign === "minus" ? -c.amountFcfa : c.amountFcfa;
  return { revenueDeltaFcfa: c.scope === "both" ? signed : 0, profitDeltaFcfa: signed };
}

export type FeeInput = { label: string; amountText: string };
export type SaleInput = { channel: unknown; productSizeId: unknown; priceText: string; phone: string; fees: FeeInput[] };
export type SaleValues = { channel: SaleChannel; productSizeId: string; pricePaidFcfa: number; phoneE164: string; fees: { label: string; amountFcfa: number }[] };
export type SaleErrors = Partial<Record<"channel" | "productSizeId" | "price" | "phone" | "fees", string>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateSale(input: SaleInput): { ok: true; values: SaleValues } | { ok: false; errors: SaleErrors } {
  const errors: SaleErrors = {};
  const channel = CHANNELS.find((c) => c === input.channel);
  if (!channel) errors.channel = "Choisissez un canal.";
  if (typeof input.productSizeId !== "string" || !UUID.test(input.productSizeId)) errors.productSizeId = "Choisissez une pointure.";
  const price = parseFcfa(input.priceText);
  if (price === null || price < 1) errors.price = "Saisissez le prix encaissé, en FCFA.";
  const phone = parseBeninPhone(input.phone);
  if (!phone.ok) errors.phone = phone.message;

  const fees: SaleValues["fees"] = [];
  if (input.fees.length > MAX_FEE_LINES) errors.fees = `${MAX_FEE_LINES} frais au plus.`;
  for (const fee of input.fees) {
    const label = fee.label.trim();
    if (label === "" && fee.amountText.trim() === "") continue; // ligne laissée vide
    const amount = parseFcfa(fee.amountText);
    if (label === "" || label.length > MAX_LABEL_LENGTH || amount === null) {
      errors.fees = "Chaque frais a un libellé et un montant en FCFA.";
      break;
    }
    fees.push({ label, amountFcfa: amount });
  }
  if (Object.keys(errors).length > 0 || !channel || !phone.ok || price === null) return { ok: false, errors };
  return { ok: true, values: { channel, productSizeId: input.productSizeId as string, pricePaidFcfa: price, phoneE164: phone.e164, fees } };
}

export type CorrectionInput = { sign: unknown; scope: unknown; amountText: string; note: string };
export type CorrectionValues = { sign: CorrectionSign; scope: CorrectionScope; amountFcfa: number; note: string };
export type CorrectionErrors = Partial<Record<"amount" | "note" | "sign" | "scope", string>>;

export function validateCorrection(input: CorrectionInput): { ok: true; values: CorrectionValues } | { ok: false; errors: CorrectionErrors } {
  const errors: CorrectionErrors = {};
  const sign = input.sign === "plus" || input.sign === "minus" ? input.sign : null;
  const scope = input.scope === "both" || input.scope === "profit" ? input.scope : null;
  if (!sign) errors.sign = "Choisissez le sens.";
  if (!scope) errors.scope = "Choisissez ce qui est corrigé.";
  const amount = parseFcfa(input.amountText);
  if (amount === null || amount < 1) errors.amount = "Saisissez un montant en FCFA.";
  const note = input.note.trim();
  if (note === "") errors.note = "Le motif est obligatoire.";
  else if (note.length > MAX_NOTE_LENGTH) errors.note = `${MAX_NOTE_LENGTH} caractères au plus.`;
  if (Object.keys(errors).length > 0 || !sign || !scope || amount === null) return { ok: false, errors };
  return { ok: true, values: { sign, scope, amountFcfa: amount, note } };
}

/** Motif d'annulation d'une vente : obligatoire, 300 caractères au plus. */
export function validateVoidNote(note: string): { ok: true; note: string } | { ok: false; message: string } {
  const trimmed = note.trim();
  if (trimmed === "") return { ok: false, message: "Le motif est obligatoire." };
  if (trimmed.length > MAX_NOTE_LENGTH) return { ok: false, message: `${MAX_NOTE_LENGTH} caractères au plus.` };
  return { ok: true, note: trimmed };
}

/** Écriture inverse d'une vente annulée : exactement l'opposé du CA et du bénéfice d'origine. */
export function voidLedger(original: { revenueDeltaFcfa: number; profitDeltaFcfa: number }): { revenueDeltaFcfa: number; profitDeltaFcfa: number } {
  return { revenueDeltaFcfa: -original.revenueDeltaFcfa, profitDeltaFcfa: -original.profitDeltaFcfa };
}

/** « Ruth Akpo » → « Ruth A. » ; un seul mot reste tel quel. */
export function shortName(name: string): string {
  const [first, second] = name.trim().split(/\s+/);
  if (!first) return "—";
  return second ? `${first} ${second[0].toUpperCase()}.` : first;
}

/** Comparaison du prix encaissé au prix du catalogue, sous le champ prix. */
export function priceHint(priceFcfa: number | null, catalogFcfa: number): string {
  if (priceFcfa === null || priceFcfa === catalogFcfa) return "Prix catalogue proposé.";
  const gap = Math.abs(priceFcfa - catalogFcfa);
  const text = String(gap).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return priceFcfa < catalogFcfa ? `${text}\u00a0FCFA sous le prix catalogue.` : `${text}\u00a0FCFA au-dessus du prix catalogue.`;
}
