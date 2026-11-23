/**
 * Zeit-Hilfen. Konvention:
 * - Zeitpunkte (Dienst-/OP-Beginn, Stempel) werden als UTC gespeichert und in Europe/Berlin angezeigt.
 * - Kalendertage werden als 00:00 UTC des jeweiligen Tages gespeichert.
 * Keine Alias-Imports, damit die Datei auch im Seed-Script (tsx) nutzbar ist.
 */

export const APP_TIME_ZONE = "Europe/Berlin";

/** Offset der Zeitzone gegenüber UTC in Minuten zu einem Zeitpunkt */
function tzOffsetMinutes(date: Date, timeZone = APP_TIME_ZONE): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Kalendertag (als 00:00-UTC-Datum) + lokale Uhrzeit "HH:MM" in Berlin → UTC-Zeitpunkt */
export function berlinDateTime(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  const naiveUtc = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m);
  // zweimal korrigieren, damit Sommer-/Winterzeit-Grenzen stimmen
  let result = naiveUtc - tzOffsetMinutes(new Date(naiveUtc)) * 60000;
  result = naiveUtc - tzOffsetMinutes(new Date(result)) * 60000;
  return new Date(result);
}

/** Heutiger Kalendertag in Berlin als 00:00-UTC-Datum */
export function berlinToday(now = new Date()): Date {
  const [y, mo, d] = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .split("-")
    .map(Number);
  return new Date(Date.UTC(y, mo - 1, d));
}

export function addDays(day: Date, n: number): Date {
  return new Date(day.getTime() + n * 86400000);
}

/** Montag der Woche, in der `day` liegt (ISO-Woche) */
export function mondayOf(day: Date): Date {
  const isoWeekday = ((day.getUTCDay() + 6) % 7) + 1; // 1 = Mo … 7 = So
  return addDays(day, -(isoWeekday - 1));
}

/** Aktuelle Arbeitswoche Mo–Fr als Liste von Kalendertagen */
export function currentWorkWeek(now = new Date()): Date[] {
  const monday = mondayOf(berlinToday(now));
  return [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
}

export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(date);
}

/** Kalendertag (00:00 UTC) formatieren */
export function formatDay(day: Date, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "2-digit" }): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", ...opts }).format(day);
}

export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: APP_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
