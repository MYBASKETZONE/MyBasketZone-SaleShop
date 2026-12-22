const E164 = /^\+[1-9][0-9]{7,14}$/;

export function isE164(value: string): boolean {
  return E164.test(value);
}

/** « https://wa.me/22901…?text=… » ; null si le numéro n'est pas au format E.164. */
export function whatsappLink(phoneE164: string | null | undefined, message?: string): string | null {
  if (!phoneE164 || !isE164(phoneE164)) return null;
  const base = `https://wa.me/${phoneE164.slice(1)}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export type PreorderNote = {
  campaignName: string;
  /** Date de fin de campagne, déjà formatée (« 14 déc. 2026 »). */
  endsLabel: string;
  /** « 530 · EU 42 » par paire. */
  pairs: string[];
};

/**
 * Message prérempli de confirmation d'une commande (CdC §4.2). En précommande, il rappelle la campagne, les paires
 * et que l'arrivage vient après la campagne : l'équipe sait tout de suite de quoi il s'agit, le client aussi.
 * Le montant n'y figure jamais (celui qui fait foi est sur la page de suivi).
 */
export function confirmationMessage(reference: string, preorder?: PreorderNote | null): string {
  if (!preorder) return `Bonjour, je confirme ma commande ${reference}`;
  return [
    "Bonjour 👋",
    `Je confirme ma précommande ${reference} (${preorder.campaignName}) :`,
    ...preorder.pairs.map((p) => `• ${p}`),
    `J’ai bien noté que ma paire arrive après la fin de la campagne (${preorder.endsLabel}).`,
    "Envoyez-moi les moyens de paiement, merci !",
  ].join("\n");
}

/** Message que l'équipe copie quand une précommande est arrivée en boutique. */
export function arrivalMessage(input: { firstName: string; reference: string; pairs: string[]; trackingUrl: string }): string {
  return [
    `Bonne nouvelle ${input.firstName} 🎉`,
    `Votre précommande ${input.reference} est arrivée en boutique :`,
    ...input.pairs.map((p) => `• ${p}`),
    "Dites-nous où et quand vous la faire livrer.",
    `Suivi : ${input.trackingUrl}`,
  ].join("\n");
}

/** Message prérempli depuis la page de suivi. */
export function contactMessage(reference: string): string {
  return `Bonjour, je vous contacte au sujet de ma commande ${reference}`;
}

/**
 * Message prérempli pour « Relancer » une commande remise au livreur depuis plus de 3 jours : rassurer le client et lui
 * proposer d'organiser la livraison avec l'équipe (formulation proposée, à valider : decisions.md, points ouverts).
 */
export function lateHandoverMessage(firstName: string, reference: string): string {
  return [
    `Bonjour ${firstName} 👋`,
    `C’est l’équipe Mybasketzone au sujet de votre commande ${reference}.`,
    "Votre paire est bien en route : nous faisons le point avec le livreur. Restez joignable, ou dites-nous quand et où vous préférez la recevoir.",
    "Merci pour votre patience 🙏",
  ].join("\n");
}
