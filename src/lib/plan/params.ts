import type { GroupFilter, PlanParams, PlanView } from "./types";

const VIEWS: PlanView[] = ["tag", "woche-saele", "woche-personen", "monat"];
const GROUPS: GroupFilter[] = ["ALLE", "PFLEGE", "ARZT"];

export const VIEW_LABELS: Record<PlanView, string> = {
  tag: "Tag",
  "woche-saele": "Woche (Säle)",
  "woche-personen": "Woche (Personen)",
  monat: "Monat",
};

export function isIsoDate(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

/** YYYY-MM-DD → Kalendertag (00:00 UTC) */
export function parseDay(v: string): Date {
  return new Date(`${v}T00:00:00Z`);
}

export function toIsoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

type RawParams = Record<string, string | string[] | undefined>;

export function parsePlanParams(raw: RawParams, todayIso: string): PlanParams {
  const one = (k: string) => {
    const v = raw[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const view = one("view");
  const date = one("date");
  const loc = one("loc");
  const group = one("group");
  return {
    view: VIEWS.includes(view as PlanView) ? (view as PlanView) : "woche-saele",
    date: isIsoDate(date) ? date : todayIso,
    loc: loc && /^[A-Z0-9_]+$/.test(loc) ? loc : "ALLE",
    group: GROUPS.includes(group as GroupFilter) ? (group as GroupFilter) : "ALLE",
    gapsOnly: one("gaps") === "1",
  };
}

/** Link mit geänderten Parametern; Standardwerte werden weggelassen */
export function planHref(p: PlanParams, patch: Partial<PlanParams> = {}): string {
  const n = { ...p, ...patch };
  const q = new URLSearchParams();
  if (n.view !== "woche-saele") q.set("view", n.view);
  q.set("date", n.date);
  if (n.loc !== "ALLE") q.set("loc", n.loc);
  if (n.group !== "ALLE") q.set("group", n.group);
  if (n.gapsOnly) q.set("gaps", "1");
  return `/dienstplan?${q.toString()}`;
}

/** Referenzdatum um einen Zeitraum der Ansicht verschieben (Tag ±1, Woche ±7, Monat ±1 Monat) */
export function shiftDate(p: PlanParams, dir: -1 | 1): string {
  const d = parseDay(p.date);
  if (p.view === "monat") {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1));
    return toIsoDay(t);
  }
  const step = p.view === "tag" ? 1 : 7;
  let next = new Date(d.getTime() + dir * step * 86400000);
  // In der Tagesansicht Wochenenden ohne Betrieb überspringen
  if (p.view === "tag") {
    while (next.getUTCDay() === 0 || next.getUTCDay() === 6) next = new Date(next.getTime() + dir * 86400000);
  }
  return toIsoDay(next);
}

/** ISO-Tag → Montag dieser Woche (ISO) */
export function mondayIso(iso: string): string {
  const d = parseDay(iso);
  const back = (d.getUTCDay() + 6) % 7;
  return toIsoDay(new Date(d.getTime() - back * 86400000));
}

export function addDaysIso(iso: string, n: number): string {
  return toIsoDay(new Date(parseDay(iso).getTime() + n * 86400000));
}

/** Kalendertag (YYYY-MM-DD) formatieren – zeitzonenneutral */
export function formatIsoDay(iso: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", ...opts }).format(parseDay(iso));
}
