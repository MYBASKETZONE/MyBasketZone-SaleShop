/** Listes modifiables de Paramètres : mots interdits dans les avis, destinataires du rapport du dimanche. */

export const MAX_FORBIDDEN_WORDS = 60;
export const MAX_WORD_LENGTH = 30;
export const MAX_REPORT_EMAILS = 10;

export type ListCheck<T> = { ok: true; value: T } | { ok: false; message: string };

const clean = (s: string) => s.normalize("NFC").trim().toLocaleLowerCase("fr-FR").replace(/\s+/g, " ");

/** Un mot (ou une courte expression) en minuscules, sans doublon. Les liens et numéros sont toujours filtrés à part. */
export function addForbiddenWord(list: readonly string[], input: string): ListCheck<string[]> {
  const word = clean(input);
  if (word.length < 2) return { ok: false, message: "Un mot interdit fait au moins 2 caractères." };
  if (word.length > MAX_WORD_LENGTH) return { ok: false, message: `Un mot interdit fait ${MAX_WORD_LENGTH} caractères au plus.` };
  if (list.includes(word)) return { ok: false, message: "Ce mot est déjà dans la liste." };
  if (list.length >= MAX_FORBIDDEN_WORDS) return { ok: false, message: `La liste est limitée à ${MAX_FORBIDDEN_WORDS} mots.` };
  return { ok: true, value: [...list, word] };
}

export const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

export function isEmail(input: string): boolean {
  const e = normalizeEmail(input);
  return e.length <= 254 && EMAIL_PATTERN.test(e);
}

export function addReportEmail(list: readonly string[], input: string): ListCheck<string[]> {
  const email = normalizeEmail(input);
  if (!isEmail(email)) return { ok: false, message: "Adresse e-mail invalide." };
  if (list.includes(email)) return { ok: false, message: "Cette adresse est déjà dans la liste." };
  if (list.length >= MAX_REPORT_EMAILS) return { ok: false, message: `Pas plus de ${MAX_REPORT_EMAILS} destinataires.` };
  return { ok: true, value: [...list, email] };
}

/** Le rapport doit toujours avoir au moins un destinataire une fois configuré : on refuse de retirer la dernière adresse. */
export function removeReportEmail(list: readonly string[], email: string): ListCheck<string[]> {
  if (!list.includes(email)) return { ok: false, message: "Adresse introuvable." };
  if (list.length === 1) return { ok: false, message: "Gardez au moins une adresse : le rapport du dimanche a besoin d’un destinataire." };
  return { ok: true, value: list.filter((e) => e !== email) };
}

export function removeForbiddenWord(list: readonly string[], word: string): ListCheck<string[]> {
  if (!list.includes(word)) return { ok: false, message: "Mot introuvable." };
  return { ok: true, value: list.filter((w) => w !== word) };
}
