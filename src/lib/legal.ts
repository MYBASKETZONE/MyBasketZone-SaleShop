/**
 * Identité légale de l'éditeur, affichée dans les mentions légales. Valeurs fournies par le client : tant qu'une valeur est
 * `null`, la page affiche « [à compléter] » (on n'invente jamais une raison sociale, un RCCM ou un IFU).
 * Renseigner ici dès réception, puis passer `LEGAL_COMPLETE` à vrai quand tout est fourni.
 */
export const LEGAL = {
  /** Raison sociale ou nom commercial déclaré. */
  companyName: null as string | null,
  /** Adresse du siège ou de la boutique. */
  address: null as string | null,
  /** Registre du commerce (RCCM). */
  rccm: null as string | null,
  /** Identifiant fiscal unique (IFU). */
  ifu: null as string | null,
  /** Nom du responsable de la publication. */
  publisher: null as string | null,
};

export const LEGAL_COMPLETE = Object.values(LEGAL).every((v) => v !== null && v.trim() !== "");
