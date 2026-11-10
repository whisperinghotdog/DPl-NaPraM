import { computeAccount, type Account, type AccountAbsence, type AccountShift } from "../domain/hours";
import type { AbsenceType } from "../domain/parser";
import type { Ctx } from "./context";

export interface AccountEmployee {
  id: string;
  weeklyTargetHours: number;
  vacationDaysPerYear: number;
  openingBalanceMinutes: number;
  accountStart: string;
}

/**
 * Stundenkonten zum Stichtag – wird bei jedem Lesen frisch aus Schichten und Abwesenheiten berechnet,
 * damit jede Planänderung sofort (in Echtzeit) im Saldo sichtbar ist.
 */
export async function loadAccounts(ctx: Ctx, employees: readonly AccountEmployee[], asOf: string): Promise<Map<string, Account>> {
  const ids = employees.map((e) => e.id);
  const result = new Map<string, Account>();
  if (ids.length === 0) return result;
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const yearEnd = `${asOf.slice(0, 4)}-12-31`;
  const earliest = employees.reduce((min, e) => (e.accountStart < min ? e.accountStart : min), yearStart);

  const [assignments, absences] = await Promise.all([
    ctx.db.assignment.findMany({
      where: { employeeId: { in: ids }, cancelledOn: null, date: { gte: earliest, lte: asOf } },
      select: { employeeId: true, date: true, startMinutes: true, endMinutes: true },
    }),
    ctx.db.absence.findMany({
      where: { employeeId: { in: ids }, date: { gte: earliest, lte: yearEnd } },
      select: { employeeId: true, date: true, type: true, creditedMinutes: true },
    }),
  ]);

  const shiftsBy = new Map<string, AccountShift[]>();
  for (const a of assignments) {
    const list = shiftsBy.get(a.employeeId) ?? [];
    list.push({ date: a.date, start: a.startMinutes, end: a.endMinutes });
    shiftsBy.set(a.employeeId, list);
  }
  const absencesBy = new Map<string, AccountAbsence[]>();
  for (const a of absences) {
    const list = absencesBy.get(a.employeeId) ?? [];
    list.push({ date: a.date, type: a.type as AbsenceType, creditedMinutes: a.creditedMinutes });
    absencesBy.set(a.employeeId, list);
  }

  for (const e of employees) {
    result.set(
      e.id,
      computeAccount({
        weeklyTargetHours: e.weeklyTargetHours,
        vacationDaysPerYear: e.vacationDaysPerYear,
        openingBalanceMinutes: e.openingBalanceMinutes,
        from: e.accountStart,
        to: asOf,
        shifts: shiftsBy.get(e.id) ?? [],
        absences: absencesBy.get(e.id) ?? [],
      }),
    );
  }
  return result;
}
