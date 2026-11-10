import { QUALIFICATION_LABELS, type Qualification } from "../domain/constants";
import type { Account } from "../domain/hours";
import { netDayMinutes } from "../domain/hours";
import type { AbsenceType, Tag } from "../domain/parser";
import { addDays, mondayOf } from "../domain/time";
import { loadAccounts } from "./accounts";
import { requireEmployeeId, requirePermission, ValidationError, type Ctx } from "./context";

export interface MyShift {
  date: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  startMinutes: number;
  endMinutes: number;
  netMinutes: number;
  tags: Tag[];
  cancelledOn: string | null;
}

export interface MyAbsence {
  date: string;
  type: AbsenceType;
}

export interface Dashboard {
  employee: { id: string; kuerzel: string; name: string; qualificationLabel: string; weeklyTargetHours: number; vacationDaysPerYear: number };
  account: Account;
  shifts: MyShift[];
  absences: MyAbsence[];
  locations: { id: string; code: string; name: string }[];
}

/** Eigene Schichten im Zeitraum – nur aus veröffentlichten Wochen. */
export async function getMyShifts(ctx: Ctx, from: string, to: string): Promise<MyShift[]> {
  requirePermission(ctx, "self:read");
  const employeeId = requireEmployeeId(ctx);
  const published = new Set((await ctx.db.publishedWeek.findMany({ where: { weekStart: { gte: mondayOf(from), lte: to } } })).map((w) => w.weekStart));
  const rows = await ctx.db.assignment.findMany({
    where: { employeeId, date: { gte: from, lte: to } },
    include: { location: true },
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
  });
  return rows
    .filter((a) => published.has(mondayOf(a.date)))
    .map((a) => ({
      date: a.date,
      locationId: a.locationId,
      locationCode: a.location.code,
      locationName: a.location.name,
      startMinutes: a.startMinutes,
      endMinutes: a.endMinutes,
      netMinutes: netDayMinutes([{ start: a.startMinutes, end: a.endMinutes }]),
      tags: a.tags === "" ? [] : (a.tags.split(",") as Tag[]),
      cancelledOn: a.cancelledOn,
    }));
}

/** Persönliches Dashboard: aktueller Dienstplan, Stundenkonto und Resturlaub. */
export async function getDashboard(ctx: Ctx, today: string, horizonDays = 28): Promise<Dashboard> {
  requirePermission(ctx, "self:read");
  const employeeId = requireEmployeeId(ctx);
  const employee = await ctx.db.employee.findFirst({ where: { id: employeeId } });
  if (!employee) throw new ValidationError("Mitarbeiter nicht gefunden");
  const to = addDays(today, horizonDays);
  const [accounts, shifts, absences, locations] = await Promise.all([
    loadAccounts(ctx, [employee], today),
    getMyShifts(ctx, today, to),
    ctx.db.absence.findMany({ where: { employeeId, date: { gte: today, lte: to } }, orderBy: { date: "asc" } }),
    ctx.db.location.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  const account = accounts.get(employee.id);
  if (!account) throw new ValidationError("Stundenkonto konnte nicht berechnet werden");
  const absenceByDate = new Map(absences.map((a) => [a.date, a.type as AbsenceType]));
  return {
    employee: {
      id: employee.id,
      kuerzel: employee.kuerzel,
      name: employee.name,
      qualificationLabel: QUALIFICATION_LABELS[employee.qualification as Qualification],
      weeklyTargetHours: employee.weeklyTargetHours,
      vacationDaysPerYear: employee.vacationDaysPerYear,
    },
    account,
    shifts,
    absences: [...absenceByDate.entries()].map(([date, type]) => ({ date, type })),
    locations: locations.map((l) => ({ id: l.id, code: l.code, name: l.name })),
  };
}
