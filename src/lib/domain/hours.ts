/** Netto-Stundenberechnung, Tages-Soll und Stundenkonto. */
import type { AbsenceType } from "./parser";
import { isWorkday } from "./time";

export interface Interval {
  start: number;
  end: number;
}

/** Gesetzliche Pause: 30 Min. ab 6 Std., 45 Min. ab 9 Std. Arbeitszeit. */
export function requiredBreakMinutes(workMinutes: number): number {
  if (workMinutes >= 9 * 60) return 45;
  if (workMinutes >= 6 * 60) return 30;
  return 0;
}

/** Netto-Arbeitszeit einer einzelnen Schicht. */
export function netShiftMinutes(start: number, end: number): number {
  return netDayMinutes([{ start, end }]);
}

/** Vereinigt überlappende Intervalle. */
export function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const cur of sorted) {
    const last = merged[merged.length - 1];
    if (last && cur.start <= last.end) last.end = Math.max(last.end, cur.end);
    else merged.push({ ...cur });
  }
  return merged;
}

/**
 * Netto-Arbeitszeit eines Tages: Anwesenheit (überlappungsfrei) abzüglich der gesetzlichen Pause.
 * Lücken zwischen zwei Schichten zählen bereits als genommene Pause.
 */
export function netDayMinutes(intervals: readonly Interval[]): number {
  const merged = mergeIntervals(intervals);
  if (merged.length === 0) return 0;
  const presence = merged.reduce((sum, i) => sum + (i.end - i.start), 0);
  const gaps = merged[merged.length - 1].end - merged[0].start - presence;
  const deducted = Math.max(0, requiredBreakMinutes(presence) - gaps);
  return presence - deducted;
}

/** Tages-Sollzeit in Minuten (5-Tage-Woche). */
export function dailyTargetMinutes(weeklyTargetHours: number): number {
  return Math.round((weeklyTargetHours * 60) / 5);
}

/**
 * Verrechnung einer Abwesenheit mit dem Tages-Soll:
 * Urlaub und Krank schreiben das Tages-Soll gut (saldoneutral),
 * Freizeitausgleich schreibt nichts gut (Saldo sinkt um das Tages-Soll).
 */
export function absenceCreditMinutes(type: AbsenceType, date: string, weeklyTargetHours: number): number {
  if (!isWorkday(date) || type === "FZA") return 0;
  return dailyTargetMinutes(weeklyTargetHours);
}

export interface AccountShift {
  date: string;
  start: number;
  end: number;
}

export interface AccountAbsence {
  date: string;
  type: AbsenceType;
  creditedMinutes: number;
}

export interface AccountInput {
  weeklyTargetHours: number;
  vacationDaysPerYear: number;
  openingBalanceMinutes: number;
  /** erster Tag des Kontos (inklusive) */
  from: string;
  /** Stichtag (inklusive) */
  to: string;
  shifts: readonly AccountShift[];
  absences: readonly AccountAbsence[];
}

export interface Account {
  targetMinutes: number;
  workedMinutes: number;
  creditedMinutes: number;
  /** Überstundensaldo = Übertrag + Ist + Gutschriften − Soll */
  balanceMinutes: number;
  vacationTaken: number;
  vacationRemaining: number;
}

function countWorkdays(from: string, to: string): number {
  let count = 0;
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

/** Berechnet das Stundenkonto im Zeitraum [from, to]; Urlaub zählt im Kalenderjahr des Stichtags (inkl. geplanter Tage). */
export function computeAccount(input: AccountInput): Account {
  const inRange = (date: string) => date >= input.from && date <= input.to;
  const targetMinutes = input.from > input.to ? 0 : countWorkdays(input.from, input.to) * dailyTargetMinutes(input.weeklyTargetHours);

  const byDate = new Map<string, Interval[]>();
  for (const s of input.shifts) {
    if (!inRange(s.date)) continue;
    const list = byDate.get(s.date) ?? [];
    list.push({ start: s.start, end: s.end });
    byDate.set(s.date, list);
  }
  let workedMinutes = 0;
  for (const intervals of byDate.values()) workedMinutes += netDayMinutes(intervals);

  // Mehrere Abwesenheits-Einträge am selben Tag (z. B. Antrag + Planzelle) zählen nur einmal.
  const creditByDate = new Map<string, number>();
  for (const a of input.absences) {
    if (inRange(a.date)) creditByDate.set(a.date, Math.max(creditByDate.get(a.date) ?? 0, a.creditedMinutes));
  }
  const creditedMinutes = [...creditByDate.values()].reduce((sum, m) => sum + m, 0);

  const year = input.to.slice(0, 4);
  const vacationDates = new Set(
    input.absences.filter((a) => a.type === "U" && a.date.startsWith(year) && isWorkday(a.date)).map((a) => a.date),
  );
  const vacationTaken = vacationDates.size;

  return {
    targetMinutes,
    workedMinutes,
    creditedMinutes,
    balanceMinutes: input.openingBalanceMinutes + workedMinutes + creditedMinutes - targetMinutes,
    vacationTaken,
    vacationRemaining: input.vacationDaysPerYear - vacationTaken,
  };
}
