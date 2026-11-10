import {
  ABSENCE_COLUMN_KEY,
  PLAN_ROWS,
  QUALIFICATION_FALLBACK,
  isQualification,
  type CellRow,
  type LocationKind,
  type PlanRow,
  type Qualification,
} from "../domain/constants";
import { absenceCreditMinutes, dailyTargetMinutes, netDayMinutes, type Interval } from "../domain/hours";
import { parseCell, parseMeta, resolveTimes, type AbsenceType, type KnownEmployee, type Tag } from "../domain/parser";
import { evaluateRules, type RuleShift } from "../domain/rules";
import { addDays, formatDate, formatTime, isIsoDate, isoWeek, mondayOf, weekDates } from "../domain/time";
import { loadAccounts } from "./accounts";
import { requirePermission, ValidationError, type Ctx } from "./context";
import { notifyEmployees } from "./notifications";

export interface CellInput {
  date: string;
  /** Location-ID oder "ABW" */
  locationKey: string;
  row: CellRow;
  text: string;
}

export interface EntryView {
  raw: string;
  kuerzel: string | null;
  employeeId: string | null;
  /** aufgelöste Dienstzeit, z. B. "07:30–13:00" */
  time: string | null;
  absence: AbsenceType | null;
  tags: Tag[];
  cancelled: boolean;
  /** Regelverstöße + Parser-Hinweise (nie blockierend) */
  warnings: string[];
}

export interface CellView {
  text: string;
  entries: EntryView[];
  /** Hinweise auf Zellenebene (z. B. ungültige OP-Zeitspanne) */
  warnings: string[];
  cancelledOn: string | null;
}

export interface LocationView {
  id: string;
  code: string;
  name: string;
  kind: LocationKind;
  groupName: string | null;
}

export interface EmployeeWeekView {
  id: string;
  kuerzel: string;
  name: string;
  qualification: Qualification;
  weekTargetMinutes: number;
  /** Netto-Ist der Woche inkl. Abwesenheits-Gutschriften */
  weekActualMinutes: number;
  /** Stundensaldo zum Ende der angezeigten Woche */
  balanceMinutes: number;
  vacationRemaining: number;
}

export interface AbsenceView {
  date: string;
  employeeId: string;
  kuerzel: string;
  type: AbsenceType;
  /** true = aus genehmigtem Antrag (nicht aus einer Planzelle) */
  fromRequest: boolean;
}

export interface WeekPlan {
  weekStart: string;
  calendarWeek: number;
  dates: string[];
  published: boolean;
  locations: LocationView[];
  employees: EmployeeWeekView[];
  cells: Record<string, CellView>;
  absences: AbsenceView[];
  operateurs: string[];
}

export function cellKey(date: string, locationKey: string, row: CellRow): string {
  return `${date}|${locationKey}|${row}`;
}

const CELL_ROWS: readonly string[] = ["META", "ARZT", "PFLEGE", "ABW"];
const FALLBACK_TIMES = { startMinutes: 7 * 60 + 30, endMinutes: 15 * 60 + 30 };

interface Masterdata {
  locations: Map<string, { id: string; code: string; name: string; kind: string; groupName: string | null }>;
  employees: Map<string, { id: string; kuerzel: string; name: string; qualification: string; weeklyTargetHours: number }>;
  known: KnownEmployee[];
  shiftTypes: Map<string, { startMinutes: number; endMinutes: number }>;
}

async function loadMasterdata(ctx: Ctx): Promise<Masterdata> {
  const [locations, employees, shiftTypes] = await Promise.all([
    ctx.db.location.findMany({ orderBy: { sortOrder: "asc" } }),
    ctx.db.employee.findMany({ where: { active: true }, orderBy: { kuerzel: "asc" } }),
    ctx.db.shiftType.findMany(),
  ]);
  return {
    locations: new Map(locations.map((l) => [l.id, l])),
    employees: new Map(employees.map((e) => [e.id, e])),
    known: employees.map((e) => ({ id: e.id, kuerzel: e.kuerzel })),
    shiftTypes: new Map(shiftTypes.map((s) => [`${s.locationId}|${s.qualification}`, s])),
  };
}

/** Standard-Zeiten des Dienst-Typs (Standort x Qualifikation) inkl. Fallbacks. */
export function defaultTimesFor(
  shiftTypes: ReadonlyMap<string, { startMinutes: number; endMinutes: number }>,
  locationId: string,
  qualification: string,
  row: PlanRow,
): { startMinutes: number; endMinutes: number } {
  const candidates = [
    qualification,
    isQualification(qualification) ? QUALIFICATION_FALLBACK[qualification] : undefined,
    row === "ARZT" ? "F" : "A",
    "V",
  ];
  for (const q of candidates) {
    const hit = q ? shiftTypes.get(`${locationId}|${q}`) : undefined;
    if (hit) return hit;
  }
  return FALLBACK_TIMES;
}

/** Baut alle abgeleiteten Schichten/Abwesenheiten eines Standort-Tages neu auf. */
async function rederiveLocationDay(ctx: Ctx, md: Masterdata, date: string, locationId: string): Promise<void> {
  const cells = await ctx.db.planCell.findMany({ where: { date, locationKey: locationId } });
  const meta = parseMeta(cells.find((c) => c.row === "META")?.text ?? "");
  for (const row of PLAN_ROWS) {
    const cell = cells.find((c) => c.row === row);
    if (!cell) continue;
    await ctx.db.assignment.deleteMany({ where: { cellId: cell.id } });
    await ctx.db.absence.deleteMany({ where: { cellId: cell.id } });
    const parsed = parseCell(cell.text, md.known);
    const assignments = [];
    const absences = [];
    for (const [position, entry] of parsed.entries.entries()) {
      const employee = entry.employeeId ? md.employees.get(entry.employeeId) : undefined;
      if (!employee) continue;
      if (entry.absence) {
        absences.push({
          organizationId: ctx.organizationId,
          employeeId: employee.id,
          date,
          type: entry.absence,
          creditedMinutes: absenceCreditMinutes(entry.absence, date, employee.weeklyTargetHours),
          cellId: cell.id,
        });
        continue;
      }
      const defaults = defaultTimesFor(md.shiftTypes, locationId, employee.qualification, row);
      const times = resolveTimes(entry, { defaultStart: defaults.startMinutes, defaultEnd: defaults.endMinutes, opEnd: meta.opEnd });
      assignments.push({
        organizationId: ctx.organizationId,
        cellId: cell.id,
        date,
        locationId,
        row,
        position,
        employeeId: employee.id,
        startMinutes: times.start,
        endMinutes: times.end,
        tags: entry.tags.join(","),
        cancelledOn: entry.cancelledOn ?? parsed.cancelledOn ?? meta.cancelledOn,
      });
    }
    if (assignments.length > 0) await ctx.db.assignment.createMany({ data: assignments });
    if (absences.length > 0) await ctx.db.absence.createMany({ data: absences });
  }
}

/** Baut die Abwesenheiten der Abwesenheitsspalte eines Tages neu auf. */
async function rederiveAbsenceCell(ctx: Ctx, md: Masterdata, date: string): Promise<void> {
  const cell = await ctx.db.planCell.findFirst({ where: { date, locationKey: ABSENCE_COLUMN_KEY, row: "ABW" } });
  if (!cell) return;
  await ctx.db.absence.deleteMany({ where: { cellId: cell.id } });
  const rows = [];
  for (const entry of parseCell(cell.text, md.known).entries) {
    const employee = entry.employeeId ? md.employees.get(entry.employeeId) : undefined;
    if (!employee || !entry.absence) continue;
    rows.push({
      organizationId: ctx.organizationId,
      employeeId: employee.id,
      date,
      type: entry.absence,
      creditedMinutes: absenceCreditMinutes(entry.absence, date, employee.weeklyTargetHours),
      cellId: cell.id,
    });
  }
  if (rows.length > 0) await ctx.db.absence.createMany({ data: rows });
}

/** Fingerabdruck der Dienste je Mitarbeiter an den genannten Tagen (für Änderungs-Benachrichtigungen). */
async function scheduleFingerprints(ctx: Ctx, dates: readonly string[]): Promise<Map<string, string>> {
  const [assignments, absences] = await Promise.all([
    ctx.db.assignment.findMany({ where: { date: { in: [...dates] } }, include: { location: { select: { code: true } } } }),
    ctx.db.absence.findMany({ where: { date: { in: [...dates] } } }),
  ]);
  const parts = new Map<string, string[]>();
  const add = (employeeId: string, date: string, part: string) => {
    const key = `${employeeId}|${date}`;
    parts.set(key, [...(parts.get(key) ?? []), part]);
  };
  for (const a of assignments) add(a.employeeId, a.date, `${a.location.code}:${a.startMinutes}-${a.endMinutes}:${a.cancelledOn ?? ""}`);
  for (const a of absences) add(a.employeeId, a.date, `ABW:${a.type}`);
  return new Map([...parts.entries()].map(([key, list]) => [key, list.sort().join(";")]));
}

/**
 * Speichert Zellentexte der Planungsmatrix und leitet daraus Schichten und Abwesenheiten ab.
 * Regelverstöße blockieren das Speichern nie – sie erscheinen als Warnungen in der Ansicht.
 */
export async function saveCells(ctx: Ctx, inputs: readonly CellInput[]): Promise<void> {
  requirePermission(ctx, "plan:write");
  if (inputs.length === 0) return;
  const md = await loadMasterdata(ctx);

  for (const input of inputs) {
    if (!isIsoDate(input.date)) throw new ValidationError(`Ungültiges Datum: ${input.date}`);
    if (!CELL_ROWS.includes(input.row)) throw new ValidationError(`Ungültige Zeile: ${input.row}`);
    const isAbsenceColumn = input.locationKey === ABSENCE_COLUMN_KEY;
    if (isAbsenceColumn !== (input.row === "ABW")) throw new ValidationError("Zeile und Spalte passen nicht zusammen");
    if (!isAbsenceColumn && !md.locations.has(input.locationKey)) throw new ValidationError("Unbekannter Standort");
  }

  const dates = [...new Set(inputs.map((i) => i.date))];
  const publishedWeeks = new Set(
    (await ctx.db.publishedWeek.findMany({ where: { weekStart: { in: [...new Set(dates.map(mondayOf))] } } })).map((w) => w.weekStart),
  );
  const watchedDates = dates.filter((d) => publishedWeeks.has(mondayOf(d)));
  const before = watchedDates.length > 0 ? await scheduleFingerprints(ctx, watchedDates) : new Map<string, string>();

  const locationDays = new Set<string>();
  const absenceDays = new Set<string>();
  for (const input of inputs) {
    const where = { date: input.date, locationKey: input.locationKey, row: input.row };
    const text = input.text.trim();
    const existing = await ctx.db.planCell.findFirst({ where });
    if (text === "") {
      if (existing) await ctx.db.planCell.delete({ where: { id: existing.id } });
    } else if (existing) {
      await ctx.db.planCell.update({ where: { id: existing.id }, data: { text } });
    } else {
      await ctx.db.planCell.create({
        data: {
          organizationId: ctx.organizationId,
          ...where,
          locationId: input.locationKey === ABSENCE_COLUMN_KEY ? null : input.locationKey,
          text,
        },
      });
    }
    if (input.locationKey === ABSENCE_COLUMN_KEY) absenceDays.add(input.date);
    else locationDays.add(`${input.date}|${input.locationKey}`);
  }

  for (const key of locationDays) {
    const [date, locationId] = key.split("|");
    await rederiveLocationDay(ctx, md, date, locationId);
  }
  for (const date of absenceDays) await rederiveAbsenceCell(ctx, md, date);

  if (watchedDates.length > 0) {
    const after = await scheduleFingerprints(ctx, watchedDates);
    const changed = new Map<string, Set<string>>();
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      if (before.get(key) === after.get(key)) continue;
      const [employeeId, date] = key.split("|");
      changed.set(employeeId, (changed.get(employeeId) ?? new Set()).add(date));
    }
    for (const [employeeId, changedDates] of changed) {
      const list = [...changedDates].sort().map(formatDate).join(", ");
      await notifyEmployees(ctx, [employeeId], "SCHICHT_GEAENDERT", "Dienständerung", `Dein Dienst am ${list} wurde geändert.`);
    }
  }
}

function parseTags(tags: string): Tag[] {
  return tags === "" ? [] : (tags.split(",") as Tag[]);
}

/** Liefert die komplette Wochenansicht der Planungsmatrix inkl. Regel-Warnungen und Stundenkonten. */
export async function getWeekPlan(ctx: Ctx, anyDateInWeek: string, dayCount = 5): Promise<WeekPlan> {
  requirePermission(ctx, "plan:read");
  if (!isIsoDate(anyDateInWeek)) throw new ValidationError(`Ungültiges Datum: ${anyDateInWeek}`);
  const weekStart = mondayOf(anyDateInWeek);
  const dates = weekDates(weekStart, dayCount);
  const weekEnd = addDays(weekStart, 6);
  const md = await loadMasterdata(ctx);

  const [cells, assignments, absences, published, operateurs, employeesFull, unavailable] = await Promise.all([
    ctx.db.planCell.findMany({ where: { date: { gte: weekStart, lte: weekEnd } } }),
    ctx.db.assignment.findMany({ where: { date: { gte: addDays(weekStart, -1), lte: addDays(weekEnd, 1) } } }),
    ctx.db.absence.findMany({ where: { date: { gte: weekStart, lte: weekEnd } } }),
    ctx.db.publishedWeek.findFirst({ where: { weekStart } }),
    ctx.db.operateur.findMany({ orderBy: { name: "asc" } }),
    ctx.db.employee.findMany({ where: { active: true }, orderBy: [{ qualification: "asc" }, { kuerzel: "asc" }] }),
    ctx.db.availability.findMany({ where: { available: false } }),
  ]);

  const ruleShifts: RuleShift[] = [];
  for (const a of assignments) {
    const location = md.locations.get(a.locationId);
    if (!location || a.cancelledOn !== null) continue;
    ruleShifts.push({
      id: a.id,
      employeeId: a.employeeId,
      date: a.date,
      start: a.startMinutes,
      end: a.endMinutes,
      row: a.row as PlanRow,
      locationKind: location.kind as LocationKind,
      locationCode: location.code,
      tags: parseTags(a.tags),
    });
  }
  const warnings = evaluateRules({
    shifts: ruleShifts,
    absences: absences.map((a) => ({ employeeId: a.employeeId, date: a.date, type: a.type as AbsenceType })),
    employees: [...md.employees.values()].map((e) => ({ id: e.id, kuerzel: e.kuerzel, qualification: e.qualification as Qualification })),
    unavailabilities: unavailable.map((u) => ({ employeeId: u.employeeId, weekday: u.weekday })),
  });
  const warningsByShift = new Map<string, string[]>();
  for (const w of warnings) warningsByShift.set(w.shiftId, [...(warningsByShift.get(w.shiftId) ?? []), w.message]);
  const assignmentByCellPos = new Map(assignments.map((a) => [`${a.cellId}|${a.position}`, a]));

  const cellViews: Record<string, CellView> = {};
  for (const cell of cells) {
    const key = cellKey(cell.date, cell.locationKey, cell.row as CellRow);
    if (cell.row === "META") {
      const meta = parseMeta(cell.text);
      cellViews[key] = { text: cell.text, entries: [], warnings: meta.errors, cancelledOn: meta.cancelledOn };
      continue;
    }
    const parsed = parseCell(cell.text, md.known);
    const entries: EntryView[] = parsed.entries.map((entry, position) => {
      const assignment = assignmentByCellPos.get(`${cell.id}|${position}`);
      const entryWarnings = [...entry.errors];
      if (cell.row === "ABW" && entry.employeeId && !entry.absence) entryWarnings.push("Abwesenheitsart fehlt (-U, -K oder -FZA)");
      if (assignment) entryWarnings.push(...(warningsByShift.get(assignment.id) ?? []));
      return {
        raw: entry.raw,
        kuerzel: entry.kuerzel,
        employeeId: entry.employeeId,
        time: assignment ? `${formatTime(assignment.startMinutes)}–${formatTime(assignment.endMinutes)}` : null,
        absence: entry.absence,
        tags: entry.tags,
        cancelled: assignment ? assignment.cancelledOn !== null : false,
        warnings: [...new Set(entryWarnings)],
      };
    });
    cellViews[key] = { text: cell.text, entries, warnings: parsed.errors, cancelledOn: parsed.cancelledOn };
  }

  const accounts = await loadAccounts(ctx, employeesFull, weekEnd);
  const intervalsBy = new Map<string, Interval[]>();
  for (const a of assignments) {
    if (a.cancelledOn !== null || a.date < weekStart || a.date > weekEnd) continue;
    const key = `${a.employeeId}|${a.date}`;
    intervalsBy.set(key, [...(intervalsBy.get(key) ?? []), { start: a.startMinutes, end: a.endMinutes }]);
  }
  const weekActual = new Map<string, number>();
  for (const [key, intervals] of intervalsBy) {
    const employeeId = key.split("|")[0];
    weekActual.set(employeeId, (weekActual.get(employeeId) ?? 0) + netDayMinutes(intervals));
  }
  const creditByDay = new Map<string, number>();
  for (const a of absences) {
    const key = `${a.employeeId}|${a.date}`;
    creditByDay.set(key, Math.max(creditByDay.get(key) ?? 0, a.creditedMinutes));
  }
  for (const [key, credit] of creditByDay) {
    const employeeId = key.split("|")[0];
    weekActual.set(employeeId, (weekActual.get(employeeId) ?? 0) + credit);
  }

  return {
    weekStart,
    calendarWeek: isoWeek(weekStart),
    dates,
    published: published !== null,
    locations: [...md.locations.values()].map((l) => ({ id: l.id, code: l.code, name: l.name, kind: l.kind as LocationKind, groupName: l.groupName })),
    employees: employeesFull.map((e) => ({
      id: e.id,
      kuerzel: e.kuerzel,
      name: e.name,
      qualification: e.qualification as Qualification,
      weekTargetMinutes: dailyTargetMinutes(e.weeklyTargetHours) * 5,
      weekActualMinutes: weekActual.get(e.id) ?? 0,
      balanceMinutes: accounts.get(e.id)?.balanceMinutes ?? 0,
      vacationRemaining: accounts.get(e.id)?.vacationRemaining ?? e.vacationDaysPerYear,
    })),
    cells: cellViews,
    absences: absences
      .filter((a) => md.employees.has(a.employeeId))
      .map((a) => ({
        date: a.date,
        employeeId: a.employeeId,
        kuerzel: md.employees.get(a.employeeId)?.kuerzel ?? "?",
        type: a.type as AbsenceType,
        fromRequest: a.cellId === null,
      })),
    operateurs: operateurs.map((o) => o.name),
  };
}

/** Veröffentlicht eine Woche und benachrichtigt alle darin eingeplanten Mitarbeiter. */
export async function publishWeek(ctx: Ctx, anyDateInWeek: string): Promise<number> {
  requirePermission(ctx, "plan:publish");
  const weekStart = mondayOf(anyDateInWeek);
  const weekEnd = addDays(weekStart, 6);
  const existing = await ctx.db.publishedWeek.findFirst({ where: { weekStart } });
  if (existing) await ctx.db.publishedWeek.update({ where: { id: existing.id }, data: { publishedAt: new Date() } });
  else await ctx.db.publishedWeek.create({ data: { organizationId: ctx.organizationId, weekStart } });
  const assigned = await ctx.db.assignment.findMany({
    where: { date: { gte: weekStart, lte: weekEnd } },
    select: { employeeId: true },
    distinct: ["employeeId"],
  });
  return notifyEmployees(
    ctx,
    assigned.map((a) => a.employeeId),
    "PLAN_VEROEFFENTLICHT",
    `Dienstplan KW ${isoWeek(weekStart)} veröffentlicht`,
    `Der Dienstplan für die Woche ab ${formatDate(weekStart)} ist jetzt einsehbar.`,
  );
}
