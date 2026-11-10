/**
 * Regel-Engine: prüft Schichten gegen ArbZG, Kollisionen, Abwesenheiten und Qualifikation.
 * Liefert ausschließlich Warnungen – das Speichern wird niemals blockiert.
 */
import { ROW_QUALIFICATIONS, QUALIFICATION_LABELS, type LocationKind, type PlanRow, type Qualification } from "./constants";
import { netDayMinutes } from "./hours";
import { ABSENCE_LABELS, type AbsenceType, type Tag } from "./parser";
import { diffDays, formatDuration, formatTime, weekdayOf } from "./time";

export const MAX_DAILY_WORK_MINUTES = 10 * 60;
export const MIN_REST_MINUTES = 11 * 60;

export type WarningCode =
  | "MAX_TAGESARBEITSZEIT"
  | "RUHEZEIT"
  | "DOPPELBUCHUNG"
  | "ABWESEND"
  | "QUALIFIKATION"
  | "NICHT_VERFUEGBAR";

export interface RuleShift {
  id: string;
  employeeId: string;
  date: string;
  start: number;
  end: number;
  row: PlanRow;
  locationKind: LocationKind;
  locationCode: string;
  tags: readonly Tag[];
}

export interface RuleAbsence {
  employeeId: string;
  date: string;
  type: AbsenceType;
}

export interface RuleEmployee {
  id: string;
  kuerzel: string;
  qualification: Qualification;
}

export interface RuleUnavailability {
  employeeId: string;
  /** 1 = Montag … 7 = Sonntag */
  weekday: number;
}

export interface RuleInput {
  shifts: readonly RuleShift[];
  absences: readonly RuleAbsence[];
  employees: readonly RuleEmployee[];
  unavailabilities?: readonly RuleUnavailability[];
}

export interface Warning {
  code: WarningCode;
  shiftId: string;
  employeeId: string;
  date: string;
  message: string;
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

/** § 3 ArbZG: maximal 10 Stunden Arbeitszeit pro Tag. */
export function checkMaxDailyWork(shifts: readonly RuleShift[], kuerzel: (id: string) => string): Warning[] {
  const warnings: Warning[] = [];
  for (const dayShifts of groupBy(shifts, (s) => `${s.employeeId}|${s.date}`).values()) {
    const net = netDayMinutes(dayShifts);
    if (net <= MAX_DAILY_WORK_MINUTES) continue;
    for (const s of dayShifts) {
      warnings.push({
        code: "MAX_TAGESARBEITSZEIT",
        shiftId: s.id,
        employeeId: s.employeeId,
        date: s.date,
        message: `${kuerzel(s.employeeId)}: ${formatDuration(net)} Std. Arbeitszeit – mehr als 10 Std. pro Tag (ArbZG § 3)`,
      });
    }
  }
  return warnings;
}

/** § 5 ArbZG: mindestens 11 Stunden Ruhezeit zwischen zwei Diensten. */
export function checkRestPeriod(shifts: readonly RuleShift[], kuerzel: (id: string) => string): Warning[] {
  const warnings: Warning[] = [];
  for (const own of groupBy(shifts, (s) => s.employeeId).values()) {
    const days = [...groupBy(own, (s) => s.date).entries()].sort(([a], [b]) => a.localeCompare(b));
    for (let i = 1; i < days.length; i++) {
      const [prevDate, prevShifts] = days[i - 1];
      const [date, curShifts] = days[i];
      const lastEnd = Math.max(...prevShifts.map((s) => s.end));
      const firstStart = Math.min(...curShifts.map((s) => s.start));
      const rest = diffDays(prevDate, date) * 1440 + firstStart - lastEnd;
      if (rest >= MIN_REST_MINUTES) continue;
      const message = `${kuerzel(curShifts[0].employeeId)}: nur ${formatDuration(rest)} Std. Ruhezeit zwischen Dienstende ${formatTime(lastEnd)} und Dienstbeginn ${formatTime(firstStart)} – mindestens 11 Std. (ArbZG § 5)`;
      for (const s of [...prevShifts.filter((p) => p.end === lastEnd), ...curShifts.filter((c) => c.start === firstStart)]) {
        warnings.push({ code: "RUHEZEIT", shiftId: s.id, employeeId: s.employeeId, date: s.date, message });
      }
    }
  }
  return warnings;
}

/** Doppelbuchung: zwei Schichten derselben Person überlappen zeitlich. */
export function checkDoubleBooking(shifts: readonly RuleShift[], kuerzel: (id: string) => string): Warning[] {
  const warnings: Warning[] = [];
  for (const dayShifts of groupBy(shifts, (s) => `${s.employeeId}|${s.date}`).values()) {
    for (const a of dayShifts) {
      const clash = dayShifts.find((b) => b.id !== a.id && a.start < b.end && b.start < a.end);
      if (!clash) continue;
      warnings.push({
        code: "DOPPELBUCHUNG",
        shiftId: a.id,
        employeeId: a.employeeId,
        date: a.date,
        message: `${kuerzel(a.employeeId)}: Doppelbuchung – gleichzeitig in ${clash.locationCode} (${formatTime(clash.start)}–${formatTime(clash.end)})`,
      });
    }
  }
  return warnings;
}

/** Einteilung trotz eingetragener Abwesenheit (-U, -K, -FZA). */
export function checkAbsence(shifts: readonly RuleShift[], absences: readonly RuleAbsence[], kuerzel: (id: string) => string): Warning[] {
  const byKey = new Map(absences.map((a) => [`${a.employeeId}|${a.date}`, a]));
  const warnings: Warning[] = [];
  for (const s of shifts) {
    const absence = byKey.get(`${s.employeeId}|${s.date}`);
    if (!absence) continue;
    warnings.push({
      code: "ABWESEND",
      shiftId: s.id,
      employeeId: s.employeeId,
      date: s.date,
      message: `${kuerzel(s.employeeId)}: eingeteilt trotz ${ABSENCE_LABELS[absence.type]} (-${absence.type})`,
    });
  }
  return warnings;
}

/** Erlaubte Qualifikationen für eine Zeile an einem Standort. */
export function allowedQualifications(row: PlanRow, kind: LocationKind): readonly Qualification[] {
  return kind === "VWT" ? ["V"] : ROW_QUALIFICATIONS[row];
}

/** Fehlende Rollen-Qualifikation (Hospitationen sind ausgenommen). */
export function checkQualification(shifts: readonly RuleShift[], employees: ReadonlyMap<string, RuleEmployee>): Warning[] {
  const warnings: Warning[] = [];
  for (const s of shifts) {
    const employee = employees.get(s.employeeId);
    if (!employee || s.tags.includes("HOSP")) continue;
    const allowed = allowedQualifications(s.row, s.locationKind);
    if (allowed.includes(employee.qualification)) continue;
    warnings.push({
      code: "QUALIFIKATION",
      shiftId: s.id,
      employeeId: s.employeeId,
      date: s.date,
      message: `${employee.kuerzel}: Qualifikation ${QUALIFICATION_LABELS[employee.qualification]} (${employee.qualification}) passt nicht – erwartet ${allowed.join("/")}`,
    });
  }
  return warnings;
}

/** Einteilung an einem Wochentag, der als „nicht verfügbar“ gemeldet ist. */
export function checkAvailability(shifts: readonly RuleShift[], unavailabilities: readonly RuleUnavailability[], kuerzel: (id: string) => string): Warning[] {
  const blocked = new Set(unavailabilities.map((u) => `${u.employeeId}|${u.weekday}`));
  return shifts
    .filter((s) => blocked.has(`${s.employeeId}|${weekdayOf(s.date)}`))
    .map((s) => ({
      code: "NICHT_VERFUEGBAR" as const,
      shiftId: s.id,
      employeeId: s.employeeId,
      date: s.date,
      message: `${kuerzel(s.employeeId)}: an diesem Wochentag als nicht verfügbar gemeldet`,
    }));
}

/** Führt alle Regeln aus. Wirft nie und blockiert nie – Ergebnis sind reine Hinweise. */
export function evaluateRules(input: RuleInput): Warning[] {
  const employees = new Map(input.employees.map((e) => [e.id, e]));
  const kuerzel = (id: string) => employees.get(id)?.kuerzel ?? "?";
  return [
    ...checkMaxDailyWork(input.shifts, kuerzel),
    ...checkRestPeriod(input.shifts, kuerzel),
    ...checkDoubleBooking(input.shifts, kuerzel),
    ...checkAbsence(input.shifts, input.absences, kuerzel),
    ...checkQualification(input.shifts, employees),
    ...checkAvailability(input.shifts, input.unavailabilities ?? [], kuerzel),
  ];
}
