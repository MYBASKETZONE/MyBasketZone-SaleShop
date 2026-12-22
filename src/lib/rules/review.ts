/**
 * Avis vérifiés (CdC §4.5, §5.5, §6.5 ; decisions.md §8). Règles pures : filtres automatiques, validation, fenêtre de modification.
 * Un avis n'existe que sur une commande livrée ; il est publié tout de suite si aucun filtre ne se déclenche, sinon mis en attente.
 */
export const FITS = ["small", "normal", "large"] as const;
export type Fit = (typeof FITS)[number];

/** Libellés côté client (formulaire) et côté équipe (modération). */
export const FIT_LABELS: Record<Fit, string> = { small: "Taille petit", normal: "Normal", large: "Taille grand" };
export const FIT_SHORT: Record<Fit, string> = { small: "Petit", normal: "Normal", large: "Grand" };
export const RATING_LABELS = ["Décevant", "Moyen", "Correct", "Très bien", "Parfait"] as const;

export const MAX_COMMENT_LENGTH = 600;
/** Un avis reste modifiable 60 jours (CdC §4.5). */
export const EDIT_WINDOW_DAYS = 60;

export type ReviewStatus = "published" | "pending" | "rejected" | "hidden";
export const HIDDEN_REASONS = ["insult", "off_topic", "personal_data"] as const;
export type HiddenReason = (typeof HIDDEN_REASONS)[number];
export const HIDDEN_REASON_LABELS: Record<HiddenReason, string> = {
  insult: "Insulte",
  off_topic: "Hors sujet",
  personal_data: "Donnée personnelle",
};

export type FilterFlag = "link" | "phone" | `word:${string}`;

/** Minuscules sans accents : « Contrefaçon » et « contrefacon » se valent. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const LINK = /(https?:\/\/|www\.|wa\.me|\b[a-z0-9-]+\.(com|bj|fr|net|org|io|me|co|app|shop)\b)/i;

/** Un numéro : 8 chiffres ou plus d'affilée, une fois retirés les espaces, points, tirets et parenthèses entre les chiffres. */
function hasPhone(text: string): boolean {
  return /\d{8,}/.test(text.replace(/(?<=\d)[\s.\-()]+(?=\d)/g, ""));
}

/** Filtres automatiques : lien, numéro de téléphone, mot de la liste noire (mot entier, pluriel compris). */
export function detectFlags(text: string, forbiddenWords: readonly string[]): FilterFlag[] {
  const flags: FilterFlag[] = [];
  if (LINK.test(text)) flags.push("link");
  if (hasPhone(text)) flags.push("phone");
  const folded = fold(text);
  for (const raw of forbiddenWords) {
    const word = fold(raw.trim());
    if (word === "") continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?<![a-z0-9])${escaped}s?(?![a-z0-9])`).test(folded)) flags.push(`word:${raw.trim()}`);
  }
  return flags;
}

export function flagLabel(flag: string): string {
  if (flag === "link") return "Lien détecté";
  if (flag === "phone") return "Numéro de téléphone détecté";
  return "Mot de la liste noire";
}

/** Passages à surligner dans un avis en attente : numéros, liens et mots interdits, dans l'ordre du texte. */
export function highlightRanges(text: string, forbiddenWords: readonly string[]): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  const add = (re: RegExp) => {
    for (const m of text.matchAll(re)) if (m.index !== undefined) ranges.push({ start: m.index, end: m.index + m[0].length });
  };
  add(/(?:\+?\d[\s.\-()]*){8,}/g);
  add(/(?:https?:\/\/|www\.|wa\.me\/?)\S*|\b[a-z0-9-]+\.(?:com|bj|fr|net|org|io|me|co|app|shop)\b\S*/gi);
  // Le texte plié garde la même longueur que l'original (un caractère décomposé reste un caractère) sauf cas rares : on vérifie.
  const folded = fold(text);
  if (folded.length === text.length) {
    for (const raw of forbiddenWords) {
      const word = fold(raw.trim());
      if (word === "") continue;
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      for (const m of folded.matchAll(new RegExp(`(?<![a-z0-9])${escaped}s?(?![a-z0-9])`, "g"))) {
        if (m.index !== undefined) ranges.push({ start: m.index, end: m.index + m[0].length });
      }
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

export type ItemInput = { orderItemId: unknown; rating: unknown; fit: unknown; comment: unknown };
export type ReviewInput = { items: unknown; orderRating: unknown; orderComment: unknown };
export type ItemValues = { orderItemId: string; rating: number; fit: Fit; comment: string | null };
export type ReviewValues = { items: ItemValues[]; orderRating: number; orderComment: string | null };

const isRating = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
const isFit = (v: unknown): v is Fit => typeof v === "string" && (FITS as readonly string[]).includes(v);

function cleanComment(v: unknown): { ok: true; value: string | null } | { ok: false } {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== "string") return { ok: false };
  const trimmed = v.trim();
  if (trimmed.length > MAX_COMMENT_LENGTH) return { ok: false };
  return { ok: true, value: trimmed === "" ? null : trimmed };
}

/**
 * Valide un avis : chaque paire livrée reçoit une note et une indication de taille (commentaire facultatif), puis une note
 * pour la commande. `reviewableIds` = paires livrées de la commande : on n'en accepte ni plus ni moins.
 */
export function validateReview(input: ReviewInput, reviewableIds: readonly string[]): { ok: true; values: ReviewValues } | { ok: false; message: string } {
  if (!Array.isArray(input.items)) return { ok: false, message: "Avis invalide." };
  const items: ItemValues[] = [];
  const seen = new Set<string>();
  for (const raw of input.items as ItemInput[]) {
    if (typeof raw !== "object" || raw === null || typeof raw.orderItemId !== "string" || !reviewableIds.includes(raw.orderItemId) || seen.has(raw.orderItemId)) {
      return { ok: false, message: "Avis invalide." };
    }
    seen.add(raw.orderItemId);
    if (!isRating(raw.rating)) return { ok: false, message: "Notez chaque paire de 1 à 5 étoiles." };
    if (!isFit(raw.fit)) return { ok: false, message: "Indiquez si la taille vous a paru petite, normale ou grande." };
    const comment = cleanComment(raw.comment);
    if (!comment.ok) return { ok: false, message: `Un commentaire fait ${MAX_COMMENT_LENGTH} caractères au plus.` };
    items.push({ orderItemId: raw.orderItemId, rating: raw.rating, fit: raw.fit, comment: comment.value });
  }
  if (items.length !== reviewableIds.length) return { ok: false, message: "Notez chaque paire de la commande." };
  if (!isRating(input.orderRating)) return { ok: false, message: "Notez la commande de 1 à 5 étoiles." };
  const orderComment = cleanComment(input.orderComment);
  if (!orderComment.ok) return { ok: false, message: `Un commentaire fait ${MAX_COMMENT_LENGTH} caractères au plus.` };
  return { ok: true, values: { items, orderRating: input.orderRating, orderComment: orderComment.value } };
}

/** Tous les textes d'un avis, pour les filtres. */
export function reviewTexts(values: ReviewValues): string {
  return [...values.items.map((i) => i.comment), values.orderComment].filter((t): t is string => t !== null).join("\n");
}

/** Statut à la création ou à la modification : publié sans filtre déclenché, sinon en attente de décision. */
export function statusForFlags(flags: readonly string[]): "published" | "pending" {
  return flags.length === 0 ? "published" : "pending";
}

export function editableUntil(from: Date): Date {
  return new Date(from.getTime() + EDIT_WINDOW_DAYS * 86_400_000);
}

/** Modifiable pendant 60 jours, sauf un avis rejeté ou masqué par l'équipe (la décision ne se contourne pas). */
export function canEditReview(review: { status: ReviewStatus; editableUntil: Date }, now: Date): boolean {
  return (review.status === "published" || review.status === "pending") && now.getTime() <= review.editableUntil.getTime();
}

/** « Fifamè D. » : prénom et initiale du nom (CdC §6.5). */
export function reviewerName(firstName: string, lastName: string): string {
  const first = firstName.trim().split(/\s+/)[0] ?? "";
  const initial = lastName.trim().charAt(0).toUpperCase();
  return initial ? `${first} ${initial}.` : first;
}

/** Note moyenne sur 5 à une décimale (« 4,6 ») ; null sans note. */
export function averageRating(ratings: readonly number[]): string | null {
  if (ratings.length === 0) return null;
  const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
  return (Math.round(avg * 10) / 10).toFixed(1).replace(".", ",");
}
