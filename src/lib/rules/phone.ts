/**
 * Numéros béninois. Depuis la réforme de la numérotation, un numéro national compte 10 chiffres
 * et commence par « 01 » (ex. 01 23 45 67 47) ; indicatif +229. Seul le Bénin est accepté pour l'instant
 * (decisions.md : indicatif fixe +229 dans le formulaire).
 */
const COUNTRY_CODE = "229";

export type PhoneParse = { ok: true; e164: string; national: string } | { ok: false; message: string };

export function parseBeninPhone(input: string): PhoneParse {
  let digits = input.replace(/[\s.\-()]/g, "");
  if (digits === "") return { ok: false, message: "Saisissez votre numéro WhatsApp." };
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) return { ok: false, message: "Le numéro ne doit contenir que des chiffres." };
  // Indicatif saisi par le client : on le retire, sans jamais confondre « 229… » avec un début de numéro à 10 chiffres.
  if (digits.startsWith(COUNTRY_CODE) && digits.length === COUNTRY_CODE.length + 10) digits = digits.slice(3);
  if (digits.length !== 10 || !digits.startsWith("01")) {
    return { ok: false, message: "Le numéro doit avoir 10 chiffres et commencer par 01, par exemple 01 23 45 67 47." };
  }
  return { ok: true, e164: `+${COUNTRY_CODE}${digits}`, national: digits };
}

/** « 0123456747 » → « 01 23 45 67 47 ». */
export function formatNational(national: string): string {
  return national.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
}

/** « +2290123456747 » → « +229 01 •• •• •• 47 » (page de suivi : le numéro n'est jamais affiché en entier). */
export function maskPhone(e164: string): string {
  const m = /^\+229(\d{10})$/.exec(e164);
  if (!m) return "••••";
  const n = m[1];
  return `+229 ${n.slice(0, 2)} •• •• •• ${n.slice(8)}`;
}
