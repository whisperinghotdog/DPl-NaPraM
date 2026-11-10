import { isQualification, type Qualification } from "../domain/constants";
import { isIsoDate } from "../domain/time";
import { requirePermission, ValidationError, type Ctx } from "./context";

export interface EmployeeInput {
  id?: string;
  kuerzel: string;
  name: string;
  qualification: string;
  weeklyTargetHours: number;
  vacationDaysPerYear: number;
  openingBalanceMinutes: number;
  accountStart: string;
  active?: boolean;
}

export interface EmployeeRecord {
  id: string;
  kuerzel: string;
  name: string;
  qualification: Qualification;
  weeklyTargetHours: number;
  vacationDaysPerYear: number;
  openingBalanceMinutes: number;
  accountStart: string;
  active: boolean;
}

const KUERZEL = /^[A-Za-zÄÖÜäöüß]{5}$/;

/** Validiert Stammdaten; liefert eine Liste von Fehlermeldungen (leer = gültig). */
export function validateEmployeeInput(input: EmployeeInput): string[] {
  const errors: string[] = [];
  if (!KUERZEL.test(input.kuerzel)) errors.push("Das Kürzel muss aus genau 5 Buchstaben bestehen (z. B. JaGei)");
  if (input.name.trim().length === 0) errors.push("Name fehlt");
  if (!isQualification(input.qualification)) errors.push("Qualifikation muss A, F, H, S oder V sein");
  if (!Number.isFinite(input.weeklyTargetHours) || input.weeklyTargetHours < 0 || input.weeklyTargetHours > 60) {
    errors.push("Vertrags-Sollstunden müssen zwischen 0 und 60 liegen");
  }
  if (!Number.isInteger(input.vacationDaysPerYear) || input.vacationDaysPerYear < 0 || input.vacationDaysPerYear > 60) {
    errors.push("Urlaubsanspruch muss zwischen 0 und 60 Tagen liegen");
  }
  if (!Number.isInteger(input.openingBalanceMinutes)) errors.push("Stundensaldo-Übertrag muss eine ganze Minutenzahl sein");
  if (!isIsoDate(input.accountStart)) errors.push("Kontostart muss ein gültiges Datum sein");
  return errors;
}

export async function listEmployees(ctx: Ctx): Promise<EmployeeRecord[]> {
  requirePermission(ctx, "employees:read");
  const rows = await ctx.db.employee.findMany({ orderBy: [{ active: "desc" }, { kuerzel: "asc" }] });
  return rows.map((e) => ({
    id: e.id,
    kuerzel: e.kuerzel,
    name: e.name,
    qualification: e.qualification as Qualification,
    weeklyTargetHours: e.weeklyTargetHours,
    vacationDaysPerYear: e.vacationDaysPerYear,
    openingBalanceMinutes: e.openingBalanceMinutes,
    accountStart: e.accountStart,
    active: e.active,
  }));
}

/** Legt einen Mitarbeiter an oder aktualisiert ihn (nur Admin). */
export async function saveEmployee(ctx: Ctx, input: EmployeeInput): Promise<string> {
  requirePermission(ctx, "employees:manage");
  const errors = validateEmployeeInput(input);
  if (errors.length > 0) throw new ValidationError(errors.join("; "));
  const duplicate = await ctx.db.employee.findFirst({ where: { kuerzel: input.kuerzel, NOT: input.id ? { id: input.id } : undefined } });
  if (duplicate) throw new ValidationError(`Das Kürzel ${input.kuerzel} ist bereits vergeben`);
  const data = {
    kuerzel: input.kuerzel,
    name: input.name.trim(),
    qualification: input.qualification,
    weeklyTargetHours: input.weeklyTargetHours,
    vacationDaysPerYear: input.vacationDaysPerYear,
    openingBalanceMinutes: input.openingBalanceMinutes,
    accountStart: input.accountStart,
    active: input.active ?? true,
  };
  if (input.id) {
    const existing = await ctx.db.employee.findFirst({ where: { id: input.id } });
    if (!existing) throw new ValidationError("Mitarbeiter nicht gefunden");
    await ctx.db.employee.update({ where: { id: input.id }, data });
    return input.id;
  }
  const created = await ctx.db.employee.create({ data: { organizationId: ctx.organizationId, ...data } });
  return created.id;
}
