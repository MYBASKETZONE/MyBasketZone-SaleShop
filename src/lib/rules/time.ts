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

const weekday = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, weekday: "short" });
const dayMonth = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, day: "numeric", month: "short" });

/** « 23 h », « 16 h 19 » */
function formatHour(date: Date): string {
  const [h, m] = formatTime(date).split(":");
  return m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

/** « Lun. 30 nov. 2026 · 23 h » : échéance d'une campagne, sous son compte à rebours. */
export function formatCampaignDate(date: Date): string {
  const text = `${weekday.format(date)} ${day.format(date)} · ${formatHour(date)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** « lun. 30 nov. à 23 h » : échéance courte des encarts de campagne. */
export function formatCampaignShort(date: Date): string {
  return `${weekday.format(date)} ${dayMonth.format(date)} à ${formatHour(date)}`;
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

const weekdayShort = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, weekday: "short" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** « Auj. 10:12 », « Ven. 18:40 » (moins d'une semaine), « 12 déc. 10:12 » : date d'une ligne de journal. */
export function formatJournalWhen(date: Date, now: Date): string {
  const hour = formatTime(date);
  if (dayKey.format(date) === dayKey.format(now)) return `Auj. ${hour}`;
  if (now.getTime() - date.getTime() < 6 * 86_400_000) {
    const w = weekdayShort.format(date);
    return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${hour}`;
  }
  return `${dayMonth.format(date)} ${hour}`;
}
