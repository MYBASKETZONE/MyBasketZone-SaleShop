import { timingSafeEqual } from "node:crypto";

/**
 * Vérifie la clé secrète d'une route `/api/cron/*` (appelée par cron-job.org).
 * La clé voyage dans l'en-tête `Authorization: Bearer <CRON_SECRET>`, jamais dans l'adresse (les adresses
 * finissent dans les journaux). Sans `CRON_SECRET` configuré, toute requête est refusée.
 */
export function isAuthorizedCron(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;
  const given = Buffer.from(match[1]);
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
