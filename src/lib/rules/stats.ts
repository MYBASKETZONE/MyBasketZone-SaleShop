/**
 * Périodes et chiffres du tableau de bord et des rapports. Fonctions pures : jours calendaires du Bénin
 * (Africa/Porto-Novo, UTC+1 toute l'année, règle 10), montants en FCFA entiers (règle 1).
 */
const ZONE = "Africa/Porto-Novo";
const OFFSET_MS = 3_600_000; // UTC+1, sans changement d'heure
const DAY_MS = 86_400_000;

const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, weekday: "short" });
const dayMonthFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, day: "numeric", month: "short" });

/** « 2026-11-21 » : jour calendaire du Bénin d'un instant. */
export function dayKey(date: Date): string {
  return dayKeyFmt.format(date);
}

const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Instant UTC du minuit béninois d'un jour « AAAA-MM-JJ » ; null si la date n'existe pas. */
export function startOfDay(key: string): Date | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return new Date(utc - OFFSET_MS);
}

export function addDays(key: string, days: number): string {
  const start = startOfDay(key);
  if (!start) throw new Error(`Date invalide : ${key}`);
  return dayKey(new Date(start.getTime() + days * DAY_MS + 12 * 3_600_000));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Mer 18 » */
function dayLabel(start: Date): string {
  const noon = new Date(start.getTime() + 12 * 3_600_000);
  return `${cap(weekdayFmt.format(noon).replace(".", ""))} ${Number(dayKey(noon).slice(8))}`;
}

/** « 18 nov. » */
function shortDate(start: Date): string {
  return dayMonthFmt.format(new Date(start.getTime() + 12 * 3_600_000));
}

export type PeriodId = "today" | "7d" | "30d" | "custom";
export type Granularity = "hour" | "day" | "week";

export type Bucket = { label: string; from: Date; to: Date };

export type Period = {
  id: PeriodId;
  /** « Aujourd'hui », « 7 jours », « 12 – 18 nov. » */
  label: string;
  from: Date;
  /** Exclu. */
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  days: number;
  granularity: Granularity;
  /** Phrase après la valeur de référence : « les 7 jours précédents ». */
  prevLabel: string;
  buckets: Bucket[];
  /** Premier et dernier jour (inclus) pour la période personnalisée. */
  fromKey: string;
  toKey: string;
};

export const MAX_CUSTOM_DAYS = 366;

export type PeriodInput = { id: PeriodId; from?: string; to?: string };
export type PeriodResult = { ok: true; period: Period } | { ok: false; message: string };

function dayBuckets(first: string, count: number): Bucket[] {
  return Array.from({ length: count }, (_, i) => {
    const from = startOfDay(addDays(first, i))!;
    return { label: dayLabel(from), from, to: new Date(from.getTime() + DAY_MS) };
  });
}

function weekBuckets(first: string, count: number): Bucket[] {
  const out: Bucket[] = [];
  const end = startOfDay(addDays(first, count))!;
  for (let i = 0; i < count; i += 7) {
    const from = startOfDay(addDays(first, i))!;
    const to = new Date(Math.min(end.getTime(), from.getTime() + 7 * DAY_MS));
    out.push({ label: `Sem. du ${Number(dayKey(new Date(from.getTime() + 12 * 3_600_000)).slice(8))}`, from, to });
  }
  return out;
}

/**
 * Résout une période. « Aujourd'hui » se compare au même jour de la semaine précédente, à la même heure ; les autres
 * à la période de même durée qui les précède (decisions.md §9). La période personnalisée ne peut pas finir dans le futur.
 */
export function resolvePeriod(input: PeriodInput, now: Date): PeriodResult {
  const today = dayKey(now);
  if (input.id === "today") {
    const from = startOfDay(today)!;
    const slices = Math.floor((now.getTime() - from.getTime()) / (2 * 3_600_000)) + 1;
    const buckets = Array.from({ length: slices }, (_, i) => {
      const f = new Date(from.getTime() + i * 2 * 3_600_000);
      return { label: `${String(i * 2).padStart(2, "0")} h`, from: f, to: new Date(f.getTime() + 2 * 3_600_000) };
    });
    const to = new Date(from.getTime() + DAY_MS);
    return {
      ok: true,
      period: {
        id: "today", label: "Aujourd’hui", from, to,
        prevFrom: new Date(from.getTime() - 7 * DAY_MS), prevTo: new Date(now.getTime() - 7 * DAY_MS),
        days: 1, granularity: "hour", prevLabel: "le même jour de la semaine dernière, à la même heure",
        buckets, fromKey: today, toKey: today,
      },
    };
  }
  let fromKey: string;
  let toKey = today;
  let label: string;
  if (input.id === "7d") {
    fromKey = addDays(today, -6);
    label = "7 jours";
  } else if (input.id === "30d") {
    fromKey = addDays(today, -29);
    label = "30 jours";
  } else {
    if (!input.from || !input.to) return { ok: false, message: "Choisissez les deux dates." };
    const a = startOfDay(input.from);
    const b = startOfDay(input.to);
    if (!a || !b) return { ok: false, message: "Date invalide." };
    if (input.from > input.to) return { ok: false, message: "La date de début doit précéder la date de fin." };
    if (input.to > today) return { ok: false, message: "La date de fin ne peut pas être dans le futur." };
    if ((b.getTime() - a.getTime()) / DAY_MS + 1 > MAX_CUSTOM_DAYS) return { ok: false, message: "Période trop longue (366 jours au plus)." };
    fromKey = input.from;
    toKey = input.to;
    label = "";
  }
  const from = startOfDay(fromKey)!;
  const to = new Date(startOfDay(toKey)!.getTime() + DAY_MS);
  const days = Math.round((to.getTime() - from.getTime()) / DAY_MS);
  const granularity: Granularity = input.id === "7d" ? "day" : input.id === "30d" ? "week" : days <= 14 ? "day" : "week";
  if (input.id === "custom") {
    const last = new Date(to.getTime() - DAY_MS);
    const a = shortDate(from);
    const b = shortDate(last);
    // Même mois : « 12 – 18 déc. » ; mois différents : « 28 nov. – 3 déc. ».
    label = fromKey === toKey ? a : fromKey.slice(0, 7) === toKey.slice(0, 7) ? `${Number(fromKey.slice(8))} – ${b}` : `${a} – ${b}`;
  }
  return {
    ok: true,
    period: {
      id: input.id, label, from, to,
      prevFrom: new Date(from.getTime() - days * DAY_MS), prevTo: from,
      days, granularity, prevLabel: `les ${days} jours précédents`,
      buckets: granularity === "day" ? dayBuckets(fromKey, days) : weekBuckets(fromKey, days),
      fromKey, toKey,
    },
  };
}

export type LedgerRow = { at: Date; kind: string; revenueFcfa: number; profitFcfa: number; /** Référence de la commande liée (remboursement, vente, échange). */ ref?: string | null };

export type Summary = {
  revenueFcfa: number;
  profitFcfa: number;
  /** Total de la période précédente (null si aucune écriture n'y existe). */
  prevRevenueFcfa: number | null;
  refundsFcfa: number;
  refundCount: number;
  series: { label: string; revenueFcfa: number; profitFcfa: number }[];
  best: { label: string; revenueFcfa: number } | null;
};

/** Cumule les écritures du journal financier par tranche de la période (CA et bénéfice nets, remboursements à part). */
export function summarize(rows: readonly LedgerRow[], period: Pick<Period, "from" | "to" | "prevFrom" | "prevTo" | "buckets">): Summary {
  const inRange = (r: LedgerRow, a: Date, b: Date) => r.at >= a && r.at < b;
  const current = rows.filter((r) => inRange(r, period.from, period.to));
  const previous = rows.filter((r) => inRange(r, period.prevFrom, period.prevTo));
  const series = period.buckets.map((b) => {
    const mine = current.filter((r) => r.at >= b.from && r.at < b.to);
    return { label: b.label, revenueFcfa: sum(mine, "revenueFcfa"), profitFcfa: sum(mine, "profitFcfa") };
  });
  const refunds = current.filter((r) => r.kind === "refund");
  let best: Summary["best"] = null;
  for (const s of series) if (s.revenueFcfa > 0 && (!best || s.revenueFcfa > best.revenueFcfa)) best = { label: s.label, revenueFcfa: s.revenueFcfa };
  return {
    revenueFcfa: sum(current, "revenueFcfa"),
    profitFcfa: sum(current, "profitFcfa"),
    prevRevenueFcfa: previous.length > 0 ? sum(previous, "revenueFcfa") : null,
    refundsFcfa: sum(refunds, "revenueFcfa"),
    refundCount: refunds.length,
    series,
    best,
  };
}

function sum(rows: readonly LedgerRow[], key: "revenueFcfa" | "profitFcfa"): number {
  return rows.reduce((n, r) => n + r[key], 0);
}

/** « + 12 % » / « − 8 % » ; null sans période précédente comparable. */
export function deltaPercent(current: number, previous: number | null): { text: string; up: boolean } | null {
  if (previous === null || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  return { text: `${pct >= 0 ? "+" : "−"} ${Math.abs(pct)} %`, up: pct >= 0 };
}

/** Marge : bénéfice / CA, en % arrondi ; null sans chiffre d'affaires. */
export function marginPercent(revenue: number, profit: number): number | null {
  return revenue > 0 ? Math.round((profit / revenue) * 100) : null;
}

/** Points d'une petite courbe (viewBox 300 × 44) : la valeur la plus haute est en haut. */
export function sparkPoints(values: readonly number[], width = 300, height = 44): { points: string; end: { x: number; y: number } } {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const coords = values.map((v, i) => ({
    x: values.length === 1 ? width : (i * width) / (values.length - 1),
    y: height - 4 - ((v - min) / span) * (height - 10),
  }));
  const fmt = (n: number) => n.toFixed(1);
  return { points: coords.map((c) => `${fmt(c.x)},${fmt(c.y)}`).join(" "), end: coords[coords.length - 1] ?? { x: width, y: height - 4 } };
}

export type OrderBuckets = { finalized: number; inProgress: number; interrupted: number; cancelled: number };

/** Répartition d'une commande selon son statut stocké ; une réservation échue compte comme interrompue (règle 4). */
export function orderBucket(status: string, expired: boolean): keyof OrderBuckets {
  if (status === "delivered") return "finalized";
  if (status === "cancelled") return "cancelled";
  if (status === "interrupted" || (status === "pending_payment" && expired)) return "interrupted";
  return "inProgress";
}

/** Lundi de la semaine d'un jour « AAAA-MM-JJ » (les semaines des rapports vont du lundi au dimanche). */
export function weekStart(key: string): string {
  const start = startOfDay(key);
  if (!start) throw new Error(`Date invalide : ${key}`);
  const weekday = new Date(start.getTime() + 12 * 3_600_000).getUTCDay(); // 0 = dimanche
  return addDays(key, -((weekday + 6) % 7));
}

const longDay = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, day: "numeric", month: "short" });

/** « Semaine du 15 au 21 nov. » ou « Semaine du 28 nov. au 4 déc. ». */
export function weekLabel(startKey: string): string {
  const a = startOfDay(startKey)!;
  const endKey = addDays(startKey, 6);
  const b = startOfDay(endKey)!;
  const noon = (d: Date) => new Date(d.getTime() + 12 * 3_600_000);
  const sameMonth = startKey.slice(0, 7) === endKey.slice(0, 7);
  return sameMonth ? `Semaine du ${Number(startKey.slice(8))} au ${longDay.format(noon(b))}` : `Semaine du ${longDay.format(noon(a))} au ${longDay.format(noon(b))}`;
}

export type WeekResult = { ok: true; period: Period; startKey: string; prevKey: string; nextKey: string | null } | { ok: false; message: string };

/**
 * Semaine d'un rapport : du lundi au dimanche, les sept jours toujours affichés (ceux à venir restent vides). Compare à la
 * semaine précédente. Sans date, ou avec une date invalide ou future, c'est la semaine en cours.
 */
export function resolveWeek(key: string | undefined, now: Date): WeekResult {
  const today = dayKey(now);
  let start = weekStart(today);
  if (key) {
    if (!startOfDay(key)) return { ok: false, message: "Semaine invalide." };
    const asked = weekStart(key);
    if (asked <= start) start = asked;
  }
  const from = startOfDay(start)!;
  const to = new Date(from.getTime() + 7 * DAY_MS);
  const prevKey = addDays(start, -7);
  const nextKey = start < weekStart(today) ? addDays(start, 7) : null;
  return {
    ok: true,
    startKey: start,
    prevKey,
    nextKey,
    period: {
      id: "custom", label: weekLabel(start), from, to,
      prevFrom: new Date(from.getTime() - 7 * DAY_MS), prevTo: from,
      days: 7, granularity: "day", prevLabel: "la semaine précédente",
      buckets: dayBuckets(start, 7), fromKey: start, toKey: addDays(start, 6),
    },
  };
}
