/** Heures et dates affichées au client : fuseau Africa/Porto-Novo (règle 10). */
const ZONE = "Africa/Porto-Novo";

const time = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });

/** « 14:14 » */
export function formatTime(date: Date): string {
  return time.format(date).replace(" h ", ":");
}

/** « 18 nov. 2026 à 02:14 » */
export function formatDateTime(date: Date): string {
  return `${day.format(date)} à ${formatTime(date)}`;
}

/** « 18 nov. 2026 » */
export function formatDay(date: Date): string {
  return day.format(date);
}

export type Remaining = { hours: number; minutes: number; expired: boolean; label: string };

/** Temps restant avant l'expiration, arrondi à la minute SUPÉRIEURE (« 11 h 59 »), jamais négatif. */
export function remaining(expiresAt: Date, now: Date): Remaining {
  const ms = expiresAt.getTime() - now.getTime();
  if (ms <= 0) return { hours: 0, minutes: 0, expired: true, label: "0 h 00" };
  const totalMinutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return { hours, minutes, expired: false, label: `${hours} h ${String(minutes).padStart(2, "0")}` };
}

/** Part de la réservation déjà écoulée, de 0 à 100 (la barre se vide avec le temps). */
export function elapsedPercent(reservedAt: Date, expiresAt: Date, now: Date): number {
  const total = expiresAt.getTime() - reservedAt.getTime();
  if (total <= 0) return 100;
  const done = ((now.getTime() - reservedAt.getTime()) / total) * 100;
  return Math.min(100, Math.max(0, done));
}
