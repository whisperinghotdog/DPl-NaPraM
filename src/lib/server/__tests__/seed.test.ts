import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";
import { ctxFromToken, login } from "../auth";
import { getDashboard } from "../me";
import { getWeekPlan } from "../plan";
import { listOpenRequests } from "../requests";
import { DEMO_EMPLOYEES, DEMO_OPERATEURS, DEMO_PASSWORD, seedDemo } from "../seed";
import { listTemplates } from "../templates";

let db: TestDb;
beforeAll(() => {
  db = createTestDb();
});
afterAll(() => db.close());

describe("Demo-Seed-Daten", () => {
  it("lädt alle NaPraM-Standorte, Operateure, Test-Mitarbeiter und einen spielbaren Wochenplan", async () => {
    const today = "2026-11-11";
    const seeded = await seedDemo(db.prisma, today);
    const { adminCtx } = seeded;

    expect(await adminCtx.db.location.count()).toBe(21);
    expect(await adminCtx.db.shiftType.count()).toBe(53);
    expect((await adminCtx.db.operateur.findMany()).map((o) => o.name).sort()).toEqual([...DEMO_OPERATEURS].sort());
    const employees = await adminCtx.db.employee.findMany();
    expect(employees).toHaveLength(DEMO_EMPLOYEES.length);
    expect(new Set(employees.map((e) => e.qualification))).toEqual(new Set(["A", "F", "H", "S", "V"]));
    for (const e of employees) expect(e.kuerzel).toMatch(/^[A-Z][a-z][A-Z][a-z]{2}$/);
    for (const kuerzel of ["JaGei", "RaNus", "UlBac", "SaHei", "NiHay", "MoKol"]) expect(seeded.employeeIds[kuerzel]).toBeDefined();

    const plan = await getWeekPlan(adminCtx, today);
    expect(plan.weekStart).toBe("2026-11-09");
    expect(plan.published).toBe(true);
    expect(Object.keys(plan.cells).length).toBeGreaterThan(40);
    expect(plan.absences.map((a) => `${a.kuerzel}-${a.type}`).sort()).toEqual(["MoKol-FZA", "NiHay-K", "SaHei-U", "SaHei-U"]);
    // Der Demo-Plan zeigt bewusst eine Regel-Warnung (NiHay krank, aber eingeteilt)
    const warnings = Object.values(plan.cells).flatMap((c) => c.entries.flatMap((e) => e.warnings));
    expect(warnings).toContain("NiHay: eingeteilt trotz Krank (-K)");

    expect((await listOpenRequests(adminCtx)).map((r) => `${r.kuerzel}:${r.type}`)).toEqual(["RaNus:URLAUB", "MoKol:FZA", "ElRot:WUNSCH"]);
    expect((await listTemplates(adminCtx)).map((t) => t.name)).toEqual(["Standardwoche"]);
  });

  it("stellt Logins für alle drei Rollen bereit", async () => {
    for (const [email, role] of [
      ["admin@napram.demo", "ADMIN"],
      ["planer@napram.demo", "PLANER"],
      ["jagei@napram.demo", "MITARBEITER"],
    ]) {
      const session = await login(db.prisma, email, DEMO_PASSWORD);
      expect(session?.role).toBe(role);
    }
    const session = await login(db.prisma, "jagei@napram.demo", DEMO_PASSWORD);
    const ctx = await ctxFromToken(db.prisma, session?.token);
    const dashboard = await getDashboard(ctx!, "2026-11-11");
    expect(dashboard.employee.kuerzel).toBe("JaGei");
    expect(dashboard.shifts.map((s) => s.date)).toEqual(["2026-11-11", "2026-11-12", "2026-11-13"]);
  });

  it("ist wiederholt ausführbar (ersetzt den Demo-Mandanten)", async () => {
    await seedDemo(db.prisma, "2026-11-11");
    expect(await db.prisma.organization.count()).toBe(1);
    expect(await db.prisma.employee.count()).toBe(DEMO_EMPLOYEES.length);
    expect(await db.prisma.location.count()).toBe(21);
  });
});
