import { parseBeninPhone } from "./phone";
import type { ReserveFailure } from "./checkout-errors";

export type CheckoutInput = { firstName: string; lastName: string; phone: string };
export type CheckoutErrors = Partial<Record<keyof CheckoutInput, string>>;

export type CheckoutParse =
  | { ok: true; firstName: string; lastName: string; phoneE164: string }
  | { ok: false; errors: CheckoutErrors };

const NAME_MAX = 60;

function cleanName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Valide le formulaire de commande (prénom, nom, numéro WhatsApp). Messages en français, par champ. */
export function parseCheckout(input: CheckoutInput): CheckoutParse {
  const errors: CheckoutErrors = {};
  const firstName = cleanName(input.firstName);
  const lastName = cleanName(input.lastName);
  if (!firstName) errors.firstName = "Saisissez votre prénom.";
  else if (firstName.length > NAME_MAX) errors.firstName = "Ce prénom est trop long.";
  if (!lastName) errors.lastName = "Saisissez votre nom.";
  else if (lastName.length > NAME_MAX) errors.lastName = "Ce nom est trop long.";
  const phone = parseBeninPhone(input.phone);
  if (!phone.ok) errors.phone = phone.message;
  if (Object.keys(errors).length > 0 || !phone.ok) return { ok: false, errors };
  return { ok: true, firstName, lastName, phoneE164: phone.e164 };
}

export type { ReserveFailure };
