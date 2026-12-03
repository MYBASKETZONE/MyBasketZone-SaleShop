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

/** Message prérempli de confirmation d'une commande (CdC §4.2). */
export function confirmationMessage(reference: string): string {
  return `Bonjour, je confirme ma commande ${reference}`;
}

/** Message prérempli depuis la page de suivi. */
export function contactMessage(reference: string): string {
  return `Bonjour, je vous contacte au sujet de ma commande ${reference}`;
}
