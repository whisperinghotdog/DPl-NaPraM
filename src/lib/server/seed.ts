import type { PrismaClient } from "@prisma/client";
import { LOCATION_SEEDS, SHIFT_TYPE_SEEDS, type Qualification, type Role } from "../domain/constants";
import { addDays, mondayOf } from "../domain/time";
import { hashPassword } from "./auth";
import { makeCtx, type Ctx } from "./context";
import { publishWeek, saveCells, type CellInput } from "./plan";
import { createAbsenceRequest, createWishRequest } from "./requests";
import { saveWeekAsTemplate } from "./templates";

export const DEMO_ORG_SLUG = "napram";
export const DEMO_PASSWORD = "demo1234";

export interface SeededOrganization {
  organizationId: string;
  /** Standort-Code -> ID */
  locationIds: Record<string, string>;
}

/** Legt einen Mandanten mit allen 21 Standorten und 53 Dienst-Typen an (Basis für jeden neuen SaaS-Kunden). */
export async function seedOrganization(base: PrismaClient, name: string, slug: string): Promise<SeededOrganization> {
  const organization = await base.organization.create({ data: { name, slug } });
  const locationIds: Record<string, string> = {};
  for (const [index, seed] of LOCATION_SEEDS.entries()) {
    const location = await base.location.create({
      data: { organizationId: organization.id, code: seed.code, name: seed.name, kind: seed.kind, groupName: seed.groupName, sortOrder: index },
    });
    locationIds[seed.code] = location.id;
  }
  await base.shiftType.createMany({
    data: SHIFT_TYPE_SEEDS.map((s) => ({
      organizationId: organization.id,
      locationId: locationIds[s.locationCode],
      qualification: s.qualification,
      startMinutes: s.startMinutes,
      endMinutes: s.endMinutes,
    })),
  });
  return { organizationId: organization.id, locationIds };
}

export interface DemoEmployee {
  kuerzel: string;
  name: string;
  qualification: Qualification;
  weeklyTargetHours: number;
  vacationDaysPerYear: number;
  openingBalanceMinutes: number;
}

/** Fiktive Test-Mitarbeiter (Kürzel aus dem Lastenheft, Namen frei erfunden). */
export const DEMO_EMPLOYEES: readonly DemoEmployee[] = [
  { kuerzel: "JaGei", name: "Jan Geisler", qualification: "F", weeklyTargetHours: 40, vacationDaysPerYear: 30, openingBalanceMinutes: 480 },
  { kuerzel: "NiHay", name: "Nico Hayek", qualification: "F", weeklyTargetHours: 40, vacationDaysPerYear: 30, openingBalanceMinutes: 0 },
  { kuerzel: "ThWeb", name: "Thea Weber", qualification: "F", weeklyTargetHours: 32, vacationDaysPerYear: 30, openingBalanceMinutes: -120 },
  { kuerzel: "DoKra", name: "Doris Krause", qualification: "F", weeklyTargetHours: 40, vacationDaysPerYear: 30, openingBalanceMinutes: 0 },
  { kuerzel: "PeLan", name: "Peter Lang", qualification: "H", weeklyTargetHours: 20, vacationDaysPerYear: 0, openingBalanceMinutes: 0 },
  { kuerzel: "BeFis", name: "Ben Fischer", qualification: "H", weeklyTargetHours: 16, vacationDaysPerYear: 0, openingBalanceMinutes: 0 },
  { kuerzel: "RaNus", name: "Rana Nussbaum", qualification: "A", weeklyTargetHours: 38.5, vacationDaysPerYear: 30, openingBalanceMinutes: 300 },
  { kuerzel: "UlBac", name: "Ulla Bachmann", qualification: "A", weeklyTargetHours: 38.5, vacationDaysPerYear: 30, openingBalanceMinutes: 0 },
  { kuerzel: "SaHei", name: "Sarah Heinz", qualification: "A", weeklyTargetHours: 30, vacationDaysPerYear: 28, openingBalanceMinutes: 0 },
  { kuerzel: "MoKol", name: "Moritz Kolb", qualification: "A", weeklyTargetHours: 38.5, vacationDaysPerYear: 30, openingBalanceMinutes: 960 },
  { kuerzel: "ElRot", name: "Elif Roth", qualification: "A", weeklyTargetHours: 38.5, vacationDaysPerYear: 30, openingBalanceMinutes: 0 },
  { kuerzel: "KaSom", name: "Karla Sommer", qualification: "S", weeklyTargetHours: 10, vacationDaysPerYear: 10, openingBalanceMinutes: 0 },
  { kuerzel: "LiBra", name: "Linus Brandt", qualification: "S", weeklyTargetHours: 10, vacationDaysPerYear: 10, openingBalanceMinutes: 0 },
  { kuerzel: "AnVog", name: "Anna Vogel", qualification: "V", weeklyTargetHours: 40, vacationDaysPerYear: 30, openingBalanceMinutes: 0 },
];

export const DEMO_OPERATEURS = ["Buchberger", "Desmyttére", "Engelschalk", "Beispiel-Operateur A", "Beispiel-Operateur B"] as const;

export interface DemoSeedResult extends SeededOrganization {
  adminCtx: Ctx;
  employeeIds: Record<string, string>;
  logins: { email: string; role: Role }[];
}

/**
 * Lädt den kompletten Demo-Mandanten „NaPraM“: Standorte, Dienst-Typen, Beispiel-Operateure,
 * Test-Mitarbeiter mit Logins, eine geplante und veröffentlichte Woche, Vorlage und offene Anträge.
 * Ein bestehender Demo-Mandant wird ersetzt.
 */
export async function seedDemo(base: PrismaClient, today: string): Promise<DemoSeedResult> {
  await base.organization.deleteMany({ where: { slug: DEMO_ORG_SLUG } });
  const org = await seedOrganization(base, "NaPraM", DEMO_ORG_SLUG);
  const organizationId = org.organizationId;
  const weekStart = mondayOf(today);
  const accountStart = weekStart;
  const passwordHash = hashPassword(DEMO_PASSWORD);

  await base.operateur.createMany({ data: DEMO_OPERATEURS.map((name) => ({ organizationId, name })) });

  const employeeIds: Record<string, string> = {};
  const logins: { email: string; role: Role }[] = [];
  for (const e of DEMO_EMPLOYEES) {
    const employee = await base.employee.create({ data: { organizationId, ...e, accountStart } });
    employeeIds[e.kuerzel] = employee.id;
    const email = `${e.kuerzel.toLowerCase()}@napram.demo`;
    await base.user.create({ data: { organizationId, email, passwordHash, role: "MITARBEITER", employeeId: employee.id } });
    logins.push({ email, role: "MITARBEITER" });
  }
  const admin = await base.user.create({ data: { organizationId, email: "admin@napram.demo", passwordHash, role: "ADMIN" } });
  await base.user.create({ data: { organizationId, email: "planer@napram.demo", passwordHash, role: "PLANER" } });
  logins.unshift({ email: "admin@napram.demo", role: "ADMIN" }, { email: "planer@napram.demo", role: "PLANER" });

  const adminCtx = makeCtx(base, admin);
  const L = org.locationIds;
  const day = (offset: number) => addDays(weekStart, offset);
  const cells: CellInput[] = [];
  const put = (offset: number, code: string, meta: string, arzt: string, pflege: string) => {
    if (meta) cells.push({ date: day(offset), locationKey: L[code], row: "META", text: meta });
    if (arzt) cells.push({ date: day(offset), locationKey: L[code], row: "ARZT", text: arzt });
    if (pflege) cells.push({ date: day(offset), locationKey: L[code], row: "PFLEGE", text: pflege });
  };
  for (let d = 0; d < 5; d++) {
    put(d, "OCM", "Beispiel-Operateur A 08:00-15:00", "JaGei", d === 2 ? "RaNus bis 12, KaSom" : "RaNus");
    put(d, "LMC", "Beispiel-Operateur B 08:00-14:00", d === 4 ? "PeLan" : "NiHay", "UlBac ab 06:15");
    put(d, "VWT", "", "", "AnVog");
  }
  put(0, "BUC", "Buchberger 08:00-13:00", "ThWeb", "MoKol");
  put(1, "DES", "Desmyttére 08:30-14:30", "ThWeb", "ElRot Einarb., MoKol");
  put(2, "ENG", "Engelschalk 08:00-12:00", "DoKra-13:00", "ElRot");
  put(3, "IMP1", "Beispiel-Operateur A 07:30-16:00", "DoKra", "SaHei, LiBra Hosp.");
  put(3, "BBM", "Beispiel-Operateur B 09:00-13:00 abgemeldet am " + `${day(1).slice(8, 10)}.${day(1).slice(5, 7)}.`, "BeFis", "MoKol");
  put(4, "PRS", "", "DoKra", "ElRot HO");
  cells.push({ date: day(0), locationKey: "ABW", row: "ABW", text: "SaHei-U" });
  cells.push({ date: day(1), locationKey: "ABW", row: "ABW", text: "SaHei-U, NiHay-K" });
  cells.push({ date: day(4), locationKey: "ABW", row: "ABW", text: "MoKol-FZA" });
  await saveCells(adminCtx, cells);
  await saveWeekAsTemplate(adminCtx, "Standardwoche", weekStart);
  await publishWeek(adminCtx, weekStart);

  const employeeCtx = async (kuerzel: string) => {
    const user = await base.user.findFirstOrThrow({ where: { employeeId: employeeIds[kuerzel] } });
    return makeCtx(base, user);
  };
  await createAbsenceRequest(await employeeCtx("RaNus"), { type: "URLAUB", dateFrom: day(7), dateTo: day(11), note: "Familienurlaub" });
  await createAbsenceRequest(await employeeCtx("MoKol"), { type: "FZA", dateFrom: day(9), dateTo: day(9) });
  await createWishRequest(await employeeCtx("ElRot"), { date: day(8), locationId: L.OCM, note: "Gerne OCM" });

  return { ...org, adminCtx, employeeIds, logins };
}
