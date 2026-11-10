import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, createTestOrg, type TestDb, type TestOrg } from "@/test/db";
import { ForbiddenError } from "@/lib/domain/rbac";
import { ctxFromToken, hashPassword, login, logout, verifyPassword } from "../auth";
import { makeCtx, requireEmployeeId, ValidationError } from "../context";
import { scopeArgs, tenantDb } from "../db";
import { listEmployees, saveEmployee, validateEmployeeInput, type EmployeeInput } from "../employees";
import { getWeekPlan, publishWeek, saveCells } from "../plan";
import { decideRequest, listOpenRequests } from "../requests";
import { rolloutTemplate, saveWeekAsTemplate } from "../templates";

const root = path.resolve(__dirname, "../../../..");
let db: TestDb;
let a: TestOrg;
let b: TestOrg;

beforeAll(async () => {
  db = createTestDb();
  a = await createTestOrg(db.prisma, "Praxis A");
  b = await createTestOrg(db.prisma, "Praxis B");
});
afterAll(() => db.close());

describe("Mandantenfähigkeit", () => {
  it("jedes Prisma-Model außer der Mandanten-Wurzel besitzt organization_id", () => {
    const schema = fs.readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)];
    expect(models.length).toBeGreaterThanOrEqual(15);
    for (const [, name, body] of models) {
      if (name === "Organization") continue;
      expect(body, `Model ${name}`).toMatch(/organizationId\s+String\s+@map\("organization_id"\)/);
      expect(body, `Model ${name}`).toMatch(/organization\s+Organization\s+@relation\(fields: \[organizationId\]/);
    }
  });

  it("jede Tabelle der Migrationen besitzt eine organization_id-Spalte", () => {
    const dir = path.join(root, "prisma/migrations");
    const sql = fs
      .readdirSync(dir)
      .filter((d) => fs.statSync(path.join(dir, d)).isDirectory())
      .map((d) => fs.readFileSync(path.join(dir, d, "migration.sql"), "utf8"))
      .join("\n");
    const tables = [...sql.matchAll(/CREATE TABLE "(\w+)" \(([\s\S]*?)\n\);/g)];
    expect(tables.length).toBeGreaterThanOrEqual(15);
    for (const [, name, body] of tables) {
      if (name === "organizations") continue;
      expect(body, `Tabelle ${name}`).toContain('"organization_id" TEXT NOT NULL');
    }
  });

  it("scopeArgs erzwingt die organization_id in Filtern und Inserts", () => {
    expect(scopeArgs("Employee", "findMany", undefined, "o1")).toEqual({ where: { organizationId: "o1" } });
    expect(scopeArgs("Employee", "update", { where: { id: "x", organizationId: "fremd" }, data: {} }, "o1")).toEqual({ where: { id: "x", organizationId: "o1" }, data: {} });
    expect(scopeArgs("Employee", "create", { data: { name: "n", organizationId: "fremd" } }, "o1")).toEqual({ data: { name: "n", organizationId: "o1" } });
    expect(scopeArgs("Employee", "createMany", { data: [{ name: "n" }] }, "o1")).toEqual({ data: [{ name: "n", organizationId: "o1" }] });
    expect(scopeArgs("Employee", "createMany", { data: { name: "n" } }, "o1")).toEqual({ data: { name: "n", organizationId: "o1" } });
    expect(scopeArgs("Employee", "upsert", { where: { id: "x" }, create: {}, update: {} }, "o1")).toEqual({
      where: { id: "x", organizationId: "o1" },
      create: { organizationId: "o1" },
      update: {},
    });
    expect(scopeArgs("Organization", "findFirst", {}, "o1")).toEqual({ where: { id: "o1" } });
  });

  it("trennt die Daten zweier Mandanten strikt", async () => {
    const empA = await a.addEmployee("JaGei", "F");
    await b.addEmployee("JaGei", "F"); // gleiches Kürzel im anderen Mandanten ist erlaubt
    await b.addEmployee("RaNus", "A");

    expect((await a.admin.db.employee.findMany()).map((e) => e.kuerzel)).toEqual(["JaGei"]);
    expect((await b.admin.db.employee.findMany()).map((e) => e.kuerzel).sort()).toEqual(["JaGei", "RaNus"]);
    expect(await a.admin.db.location.count()).toBe(21);
    expect(await b.admin.db.organization.findMany()).toHaveLength(1);

    // Fremde Datensätze sind weder lesbar noch änderbar noch löschbar
    expect(await b.admin.db.employee.findFirst({ where: { id: empA.employeeId } })).toBeNull();
    expect(await b.admin.db.employee.findUnique({ where: { id: empA.employeeId } })).toBeNull();
    await expect(b.admin.db.employee.update({ where: { id: empA.employeeId }, data: { name: "gekapert" } })).rejects.toThrow();
    expect((await b.admin.db.employee.updateMany({ where: { id: empA.employeeId }, data: { name: "gekapert" } })).count).toBe(0);
    expect((await b.admin.db.employee.deleteMany({ where: { id: empA.employeeId } })).count).toBe(0);
    expect((await db.prisma.employee.findUniqueOrThrow({ where: { id: empA.employeeId } })).name).toBe("Test JaGei");

    // Inserts landen immer im eigenen Mandanten – selbst bei manipulierter organization_id
    const created = await tenantDb(b.organizationId, db.prisma).operateur.create({ data: { organizationId: a.organizationId, name: "Dr. Fremd" } });
    expect(created.organizationId).toBe(b.organizationId);
    expect(await a.admin.db.operateur.count()).toBe(0);
  });

  it("Plan-Services liefern nur Daten des eigenen Mandanten", async () => {
    await saveCells(a.planer, [{ date: "2026-11-09", locationKey: a.locationIds.OCM, row: "ARZT", text: "JaGei" }]);
    const planB = await getWeekPlan(b.planer, "2026-11-09");
    expect(Object.keys(planB.cells)).toEqual([]);
    expect(planB.locations.every((l) => Object.values(b.locationIds).includes(l.id))).toBe(true);
    // Standort eines fremden Mandanten ist unbekannt
    await expect(saveCells(b.planer, [{ date: "2026-11-09", locationKey: a.locationIds.OCM, row: "ARZT", text: "JaGei" }])).rejects.toThrow("Unbekannter Standort");
  });
});

describe("Rollen & Rechte (RBAC)", () => {
  it("hasht Passwörter mit Salt und prüft sie", () => {
    const hash = hashPassword("geheim123");
    expect(hash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(hashPassword("geheim123")).not.toBe(hash);
    expect(verifyPassword("geheim123", hash)).toBe(true);
    expect(verifyPassword("falsch", hash)).toBe(false);
    expect(verifyPassword("geheim123", "kaputt")).toBe(false);
  });

  it("authentifiziert per E-Mail/Passwort und löst Sessions in einen Mandanten-Kontext auf", async () => {
    const user = await db.prisma.user.create({
      data: { organizationId: a.organizationId, email: "login@a.test", passwordHash: hashPassword("pw-123456"), role: "PLANER" },
    });
    expect(await login(db.prisma, "login@a.test", "falsch")).toBeNull();
    expect(await login(db.prisma, "unbekannt@a.test", "pw-123456")).toBeNull();
    const session = await login(db.prisma, " Login@A.test ", "pw-123456");
    expect(session?.role).toBe("PLANER");
    const ctx = await ctxFromToken(db.prisma, session?.token);
    expect(ctx).toMatchObject({ organizationId: a.organizationId, userId: user.id, role: "PLANER", employeeId: null });
    expect(await ctxFromToken(db.prisma, undefined)).toBeNull();
    expect(await ctxFromToken(db.prisma, "erfunden")).toBeNull();
    expect(await ctxFromToken(db.prisma, session?.token, new Date(Date.now() + 15 * 86_400_000))).toBeNull();
    await logout(db.prisma, session!.token);
    expect(await ctxFromToken(db.prisma, session?.token)).toBeNull();
  });

  it("lehnt unbekannte Rollen ab und verlangt eine Mitarbeiter-Zuordnung für Self-Service", () => {
    expect(() => makeCtx(db.prisma, { id: "u", organizationId: "o", role: "ROOT", employeeId: null })).toThrow("Unbekannte Rolle");
    expect(() => requireEmployeeId(a.admin)).toThrow(ValidationError);
  });

  it("Mitarbeiter: kein Zugriff auf Matrix, Freigaben, Vorlagen und Stammdaten", async () => {
    const employee = await a.addEmployee("RaNus", "A");
    await expect(getWeekPlan(employee, "2026-11-09")).rejects.toThrow(ForbiddenError);
    await expect(saveCells(employee, [{ date: "2026-11-09", locationKey: a.locationIds.OCM, row: "PFLEGE", text: "RaNus" }])).rejects.toThrow(ForbiddenError);
    await expect(publishWeek(employee, "2026-11-09")).rejects.toThrow(ForbiddenError);
    await expect(listOpenRequests(employee)).rejects.toThrow(ForbiddenError);
    await expect(decideRequest(employee, "x", true)).rejects.toThrow(ForbiddenError);
    await expect(saveWeekAsTemplate(employee, "x", "2026-11-09")).rejects.toThrow(ForbiddenError);
    await expect(rolloutTemplate(employee, "x", "2026-11-09", 1)).rejects.toThrow(ForbiddenError);
    await expect(listEmployees(employee)).rejects.toThrow(ForbiddenError);
  });

  it("Planer: Matrix & Freigaben ja, Stammdaten-Pflege nein; Admin: Vollzugriff", async () => {
    await expect(getWeekPlan(a.planer, "2026-11-09")).resolves.toBeDefined();
    await expect(listOpenRequests(a.planer)).resolves.toEqual([]);
    await expect(listEmployees(a.planer)).resolves.toBeDefined();
    const input: EmployeeInput = { kuerzel: "NeuMa", name: "Neu Ma", qualification: "A", weeklyTargetHours: 20, vacationDaysPerYear: 15, openingBalanceMinutes: 0, accountStart: "2026-01-01" };
    await expect(saveEmployee(a.planer, input)).rejects.toThrow(ForbiddenError);
    await expect(saveEmployee(a.admin, input)).resolves.toEqual(expect.any(String));
  });
});

describe("Mitarbeiter-Stammdaten", () => {
  const valid: EmployeeInput = {
    kuerzel: "UlBac",
    name: "Ulla Bachmann",
    qualification: "A",
    weeklyTargetHours: 38.5,
    vacationDaysPerYear: 30,
    openingBalanceMinutes: 90,
    accountStart: "2026-01-01",
  };

  it("validiert Kürzel, Qualifikation, Sollstunden, Urlaub, Saldo und Kontostart", () => {
    expect(validateEmployeeInput(valid)).toEqual([]);
    expect(validateEmployeeInput({ ...valid, kuerzel: "UlBa" })).toHaveLength(1);
    expect(validateEmployeeInput({ ...valid, kuerzel: "UlBac1" })).toHaveLength(1);
    expect(validateEmployeeInput({ ...valid, kuerzel: "Ul-ac" })).toHaveLength(1);
    expect(
      validateEmployeeInput({ kuerzel: "", name: " ", qualification: "X", weeklyTargetHours: 80, vacationDaysPerYear: 1.5, openingBalanceMinutes: 0.5, accountStart: "gestern" }),
    ).toHaveLength(7);
    expect(validateEmployeeInput({ ...valid, weeklyTargetHours: Number.NaN, vacationDaysPerYear: -1 })).toHaveLength(2);
  });

  it("speichert alle Stammdaten-Felder und aktualisiert sie", async () => {
    const id = await saveEmployee(a.admin, valid);
    const stored = (await listEmployees(a.admin)).find((e) => e.id === id);
    expect(stored).toEqual({ id, ...valid, active: true });
    await saveEmployee(a.admin, { ...valid, id, weeklyTargetHours: 30, active: false });
    const updated = (await listEmployees(a.admin)).find((e) => e.id === id);
    expect(updated).toMatchObject({ weeklyTargetHours: 30, active: false });
  });

  it("verhindert doppelte Kürzel und ungültige Eingaben", async () => {
    await expect(saveEmployee(a.admin, valid)).rejects.toThrow("bereits vergeben");
    await expect(saveEmployee(a.admin, { ...valid, kuerzel: "X" })).rejects.toThrow(ValidationError);
    await expect(saveEmployee(a.admin, { ...valid, kuerzel: "AbCde", id: "gibt-es-nicht" })).rejects.toThrow("nicht gefunden");
  });
});
