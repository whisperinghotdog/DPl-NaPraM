/** Zeit- und Datumshelfer. Uhrzeiten = Minuten ab Mitternacht, Tage = ISO-Strings (YYYY-MM-DD, UTC-basiert). */

export const TIME_PATTERN = String.raw`(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:h|Uhr)\b)?`;

export function minutesFromParts(hours: string, minutes: string | undefined): number | null {
  const hh = Number(hours);
  const mm = minutes === undefined ? 0 : Number(minutes);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh > 24 || mm > 59 || (hh === 24 && mm > 0)) return null;
  return hh * 60 + mm;
}

/** "13", "13:00", "6.15", "13 Uhr" -> Minuten; ungültig -> null. */
export function parseTime(input: string): number | null {
  const m = new RegExp(`^\\s*${TIME_PATTERN}\\s*$`, "i").exec(input);
  return m ? minutesFromParts(m[1], m[2]) : null;
}

export function formatTime(minutes: number): string {
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** 125 -> "2:05", -90 -> "-1:30" */
export function formatDuration(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const abs = Math.abs(minutes);
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function toDate(iso: string): Date {
  if (!isIsoDate(iso)) throw new Error(`Ungültiges Datum: ${iso}`);
  return new Date(`${iso}T00:00:00Z`);
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(fromIso: string, toIso: string): number {
  return Math.round((toDate(toIso).getTime() - toDate(fromIso).getTime()) / 86_400_000);
}

/** 1 = Montag … 7 = Sonntag */
export function weekdayOf(iso: string): number {
  const day = toDate(iso).getUTCDay();
  return day === 0 ? 7 : day;
}

export function isWorkday(iso: string): boolean {
  return weekdayOf(iso) <= 5;
}

export function mondayOf(iso: string): string {
  return addDays(iso, 1 - weekdayOf(iso));
}

export function weekDates(monday: string, count = 5): string[] {
  return Array.from({ length: count }, (_, i) => addDays(monday, i));
}

export function datesBetween(fromIso: string, toIso: string): string[] {
  const n = diffDays(fromIso, toIso);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(fromIso, i));
}

export function todayIso(now: Date = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

const WEEKDAY_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
export const WEEKDAY_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** "Mo 03.11." */
export function formatDayLabel(iso: string): string {
  return `${WEEKDAY_SHORT[weekdayOf(iso) - 1]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
}

export function formatDate(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

/** ISO-Kalenderwoche */
export function isoWeek(iso: string): number {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + 4 - weekdayOf(iso));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}
