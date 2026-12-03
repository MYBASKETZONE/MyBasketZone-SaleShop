/** Adresses du réseau local, pour tester depuis un téléphone en développement. */
export const LAN_ORIGINS = ["http://192.168.*.*:*", "http://10.*.*.*:*", "http://172.16.*.*:*"];

/**
 * Origines autorisées à se connecter, EN PLUS de `BETTER_AUTH_URL` (Better Auth refuse toute autre : « INVALID_ORIGIN »).
 * - En développement : le réseau local.
 * - Sur Netlify : les adresses PROPRES à ce déploiement (site, aperçu, lien permanent), connues au moment du build.
 *   Chaque aperçu a une adresse différente : une seule variable fixe ne peut pas les couvrir.
 * Aucun joker sur netlify.app : seules les adresses exactes fournies par Netlify sont acceptées.
 */
export function extraTrustedOrigins(input: { production: boolean; deployUrls: (string | undefined)[] }): string[] {
  const origins = new Set<string>(input.production ? [] : LAN_ORIGINS);
  for (const value of input.deployUrls) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === "https:") origins.add(url.origin);
    } catch {
      // adresse illisible : ignorée
    }
  }
  return [...origins];
}
