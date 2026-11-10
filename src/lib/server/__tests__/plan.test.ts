import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, createTestOrg, type TestDb, type TestOrg } from "@/test/db";
import { LOCATION_SEEDS, SHIFT_TYPE_SEEDS, type Qualification } from "@/lib/domain/constants";
import { listNotifications, markNotificationsRead } from "../notifications";
import { cellKey, defaultTimesFor, getWeekPlan, publishWeek, saveCells, type CellInput } from "../plan";

const t = (h: number, m = 0) => h * 60 + m;
const MON = "2026-11-09";
const TUE = "2026-11-10";
const WED = "2026-11-11";

let db: TestDb;
let org: TestOrg;
type Emp = Awaited<ReturnType<TestOrg["addEmployee"]>>;
const emp: Record<string, Emp> = {};

beforeAll(async () => {
  db = createTestDb();
  org = await createTestOrg(db.prisma);
  const staff: [string, Qualification][] = [
    ["JaGei", "F"],
    ["NiHay", "F"],
    ["PeLan", "H"],
    ["RaNus", "A"],
    ["UlBac", "A"],
    ["SaHei", "A"],
    ["MoKol", "A"],
    ["KaSom", "S"],
    ["AnVog", "V"],
  ];
  for (const [kuerzel, q] of staff) emp[kuerzel] = await org.addEmployee(kuerzel, q, { accountStart: MON });
});
afterAll(() => db.close());

const cell = (date: string, code: string, row: CellInput["row"], text: string): CellInput => ({
  date,
  locationKey: code === "ABW" ? "ABW" : org.locationIds[code],
  row,
  text,
});
const shiftsOf = (kuerzel: string, date: string) =>
  db.prisma.assignment.findMany({ where: { employeeId: emp[kuerzel].employeeId, date }, orderBy: { startMinutes: "asc" } });
const view = async (date: string, code: string, row: CellInput["row"]) =>
  (await getWeekPlan(org.planer, date)).cells[cellKey(date, code === "ABW" ? "ABW" : org.locationIds[code], row)];

describe("21 Standorte & 53 Dienst-Typen (Seeding)", () => {
  it("legt je Mandant 21 Standorte und 53 Dienst-Typen mit Standard-Startzeiten je Rolle an", async () => {
    const locations = await org.admin.db.location.findMany({ orderBy: { sortOrder: "asc" } });
    expect(locations.map((l) => l.code)).toEqual(LOCATION_SEEDS.map((l) => l.code));
    expect(locations.filter((l) => l.kind === "OP")).toHaveLength(19);
    const types = await org.admin.db.shiftType.findMany();
    expect(types).toHaveLength(53);
    const byCode = new Map(locations.map((l) => [l.id, l.code]));
    for (const seed of SHIFT_TYPE_SEEDS) {
      const stored = types.find((s) => byCode.get(s.locationId) === seed.locationCode && s.qualification === seed.qualification);
      expect(stored, `${seed.locationCode}/${seed.qualification}`).toMatchObject({ startMinutes: seed.startMinutes, endMinutes: seed.endMinutes });
    }
  });

  it("löst Standard-Zeiten mit Fallbacks auf", () => {
    const types = new Map([
      ["L|F", { startMinutes: 450, endMinutes: 930 }],
      ["L|A", { startMinutes: 420, endMinutes: 930 }],
      ["V|V", { startMinutes: 480, endMinutes: 990 }],
    ]);
    expect(defaultTimesFor(types, "L", "H", "ARZT").startMinutes).toBe(450); // H wie F
    expect(defaultTimesFor(types, "L", "S", "PFLEGE").startMinutes).toBe(420); // S wie A
    expect(defaultTimesFor(types, "L", "V", "PFLEGE").startMinutes).toBe(420); // Zeilen-Standard
    expect(defaultTimesFor(types, "V", "A", "PFLEGE").startMinutes).toBe(480); // Verwaltung
    expect(defaultTimesFor(types, "X", "?", "ARZT")).toEqual({ startMinutes: 450, endMinutes: 930 });
  });

  it("alle 53 Dienst-Kombinationen: Einteilung übernimmt die Standard-Zeiten des Dienst-Typs", async () => {
    const date = "2026-12-07";
    const kuerzelFor: Record<Qualification, string> = { F: "JaGei", H: "PeLan", A: "RaNus", S: "KaSom", V: "AnVog" };
    for (const seed of SHIFT_TYPE_SEEDS) {
      const row = seed.qualification === "F" || seed.qualification === "H" ? "ARZT" : "PFLEGE";
      const kuerzel = kuerzelFor[seed.qualification];
      await saveCells(org.planer, [cell(date, seed.locationCode, row, kuerzel)]);
      const stored = await db.prisma.assignment.findFirst({ where: { date, locationId: org.locationIds[seed.locationCode], employeeId: emp[kuerzel].employeeId } });
      expect(stored, `${seed.locationCode}/${seed.qualification}`).toMatchObject({ startMinutes: seed.startMinutes, endMinutes: seed.endMinutes, row });
      await saveCells(org.planer, [cell(date, seed.locationCode, row, "")]);
    }
    expect(await db.prisma.assignment.count({ where: { date } })).toBe(0);
    expect(await db.prisma.planCell.count({ where: { date } })).toBe(0);
  });
});

describe("Smart-Parser in der Planungszelle", () => {
  it("Endzeit-Modifikator: Standard-Start, Ende laut Eingabe", async () => {
    await saveCells(org.planer, [cell(MON, "OCM", "ARZT", "JaGei-13:00"), cell(MON, "OCM", "PFLEGE", "RaNus bis 12")]);
    expect((await shiftsOf("JaGei", MON))[0]).toMatchObject({ startMinutes: t(7, 30), endMinutes: t(13) });
    expect((await shiftsOf("RaNus", MON))[0]).toMatchObject({ startMinutes: t(7), endMinutes: t(12) });
  });

  it("Startzeit-Modifikator: Start laut Eingabe, Ende = geplantes OP-Ende", async () => {
    await saveCells(org.planer, [cell(MON, "LMC", "META", "Buchberger 08:00-14:00"), cell(MON, "LMC", "PFLEGE", "UlBac ab 06:15")]);
    expect((await shiftsOf("UlBac", MON))[0]).toMatchObject({ startMinutes: t(6, 15), endMinutes: t(14) });
    // Ändert sich die OP-Zeitspanne, folgt das Dienstende automatisch
    await saveCells(org.planer, [cell(MON, "LMC", "META", "Buchberger 08:00-16:00")]);
    expect((await shiftsOf("UlBac", MON))[0]).toMatchObject({ startMinutes: t(6, 15), endMinutes: t(16) });
    await saveCells(org.planer, [cell(MON, "LMC", "META", "")]);
    expect((await shiftsOf("UlBac", MON))[0]).toMatchObject({ startMinutes: t(6, 15), endMinutes: t(15, 30) });
  });

  it("Abwesenheits-Modifikator bucht den Status inkl. Tages-Soll-Verrechnung statt einer Schicht", async () => {
    await saveCells(org.planer, [cell(TUE, "ABW", "ABW", "SaHei-U, NiHay-K, MoKol-FZA"), cell(TUE, "OCM", "PFLEGE", "UlBac-ZA")]);
    const absences = await db.prisma.absence.findMany({ where: { date: TUE }, include: { employee: true }, orderBy: { type: "asc" } });
    expect(absences.map((a) => [a.employee.kuerzel, a.type, a.creditedMinutes]).sort()).toEqual([
      ["MoKol", "FZA", 0],
      ["NiHay", "K", 480],
      ["SaHei", "U", 480],
      ["UlBac", "FZA", 0],
    ]);
    expect(await shiftsOf("UlBac", TUE)).toEqual([]);
    const plan = await getWeekPlan(org.planer, TUE);
    expect(plan.absences.filter((a) => a.date === TUE).map((a) => a.kuerzel).sort()).toEqual(["MoKol", "NiHay", "SaHei", "UlBac"]);
  });

  it("sperrt abwesende Personen für OP-Zuweisungen: Einteilung erzeugt eine Warnung, blockiert aber nicht", async () => {
    await saveCells(org.planer, [cell(TUE, "LMC", "PFLEGE", "SaHei")]);
    const v = await view(TUE, "LMC", "PFLEGE");
    expect(v.entries[0].warnings).toEqual(["SaHei: eingeteilt trotz Urlaub (-U)"]);
    expect(await shiftsOf("SaHei", TUE)).toHaveLength(1);
    await saveCells(org.planer, [cell(TUE, "LMC", "PFLEGE", "")]);
  });

  it("ersetzt Abwesenheiten beim Überschreiben der Zelle und meldet fehlende Abwesenheitsart", async () => {
    await saveCells(org.planer, [cell(TUE, "ABW", "ABW", "SaHei-U, MoKol")]);
    expect(await db.prisma.absence.count({ where: { date: TUE, cellId: { not: null }, employee: { kuerzel: { in: ["NiHay", "MoKol"] } } } })).toBe(0);
    expect((await view(TUE, "ABW", "ABW")).entries[1].warnings).toEqual(["Abwesenheitsart fehlt (-U, -K oder -FZA)"]);
    await saveCells(org.planer, [cell(TUE, "ABW", "ABW", ""), cell(TUE, "OCM", "PFLEGE", "")]);
    expect(await db.prisma.absence.count({ where: { date: TUE } })).toBe(0);
  });

  it("ordnet Zusatz-Tags zu und wertet „abgemeldet am …“ als OP-Absage", async () => {
    await saveCells(org.planer, [
      cell(WED, "OCM", "PFLEGE", "RaNus Einarb., KaSom Hosp., UlBac HO"),
      cell(WED, "BBM", "META", "Engelschalk 09:00-13:00 abgemeldet am 10.11."),
      cell(WED, "BBM", "ARZT", "NiHay"),
      cell(WED, "KLE", "ARZT", "PeLan abgemeldet am 9.11."),
      cell(WED, "MUD", "PFLEGE", "MoKol, abgemeldet am 8.11."),
    ]);
    const tags = async (k: string) => (await shiftsOf(k, WED))[0];
    expect((await tags("RaNus")).tags).toBe("EINARB");
    expect((await tags("KaSom")).tags).toBe("HOSP");
    expect((await tags("UlBac")).tags).toBe("HO");
    expect(await tags("NiHay")).toMatchObject({ cancelledOn: "10.11.", endMinutes: t(13) });
    expect(await tags("PeLan")).toMatchObject({ cancelledOn: "9.11.", tags: "ABGEMELDET" });
    expect(await tags("MoKol")).toMatchObject({ cancelledOn: "8.11." });

    const plan = await getWeekPlan(org.planer, WED);
    const v = (code: string, row: CellInput["row"]) => plan.cells[cellKey(WED, org.locationIds[code], row)];
    expect(v("OCM", "PFLEGE").entries.map((e) => e.tags)).toEqual([["EINARB"], ["HOSP"], ["HO"]]);
    expect(v("BBM", "META").cancelledOn).toBe("10.11.");
    expect(v("BBM", "ARZT").entries[0].cancelled).toBe(true);
    expect(v("MUD", "PFLEGE").cancelledOn).toBe("8.11.");
    // Abgesagte OPs zählen nicht als Arbeitszeit
    expect(plan.employees.find((e) => e.kuerzel === "NiHay")?.weekActualMinutes).toBe(0);
  });

  it("zeigt Parser-Hinweise (unbekanntes Kürzel, ungültige OP-Zeit) als Warnung und speichert trotzdem", async () => {
    await saveCells(org.planer, [cell(WED, "STE", "ARZT", "XxYyy-13:00, JaGei"), cell(WED, "STE", "META", "Dr. Muster 14:00-08:00")]);
    const arzt = await view(WED, "STE", "ARZT");
    expect(arzt.text).toBe("XxYyy-13:00, JaGei");
    expect(arzt.entries[0]).toMatchObject({ employeeId: null, time: null, warnings: ["Unbekanntes Kürzel: XxYyy"] });
    expect(arzt.entries[1]).toMatchObject({ kuerzel: "JaGei", time: "07:30–15:30" });
    expect((await view(WED, "STE", "META")).warnings).toEqual(["Ungültige OP-Zeitspanne"]);
    await saveCells(org.planer, [cell(WED, "STE", "ARZT", ""), cell(WED, "STE", "META", "")]);
  });

  it("validiert Zelladressen", async () => {
    await expect(saveCells(org.planer, [cell("9.11.2026", "OCM", "ARZT", "JaGei")])).rejects.toThrow("Ungültiges Datum");
    await expect(saveCells(org.planer, [{ date: MON, locationKey: "ABW", row: "ARZT", text: "x" }])).rejects.toThrow("passen nicht zusammen");
    await expect(saveCells(org.planer, [{ date: MON, locationKey: org.locationIds.OCM, row: "XYZ" as "ARZT", text: "x" }])).rejects.toThrow("Ungültige Zeile");
    await expect(getWeekPlan(org.planer, "kaputt")).rejects.toThrow("Ungültiges Datum");
    await expect(saveCells(org.planer, [])).resolves.toBeUndefined();
  });
});

describe("Netto-Stunden & Stundenkonto in Echtzeit", () => {
  it("aktualisiert Wochen-Ist und Saldo unmittelbar nach jeder Planänderung", async () => {
    const week = "2026-11-16";
    const me = async () => (await getWeekPlan(org.planer, week)).employees.find((e) => e.kuerzel === "JaGei")!;
    const before = await me();
    expect(before.weekTargetMinutes).toBe(2400);

    // 07:30–15:30 = 8:00 brutto -> 7:30 netto (30 Min. Pause)
    await saveCells(org.planer, [cell(week, "OCM", "ARZT", "JaGei")]);
    const afterOne = await me();
    expect(afterOne.weekActualMinutes - before.weekActualMinutes).toBe(t(7, 30));
    expect(afterOne.balanceMinutes - before.balanceMinutes).toBe(t(7, 30));

    // 07:30–17:00 = 9:30 brutto -> 8:45 netto (45 Min. Pause)
    await saveCells(org.planer, [cell(week, "OCM", "ARZT", "JaGei-17:00")]);
    expect((await me()).weekActualMinutes - before.weekActualMinutes).toBe(t(8, 45));

    // Urlaub schreibt das Tages-Soll gut, FZA nicht
    await saveCells(org.planer, [cell("2026-11-17", "ABW", "ABW", "JaGei-U"), cell("2026-11-18", "ABW", "ABW", "JaGei-FZA")]);
    const withAbsences = await me();
    expect(withAbsences.weekActualMinutes - before.weekActualMinutes).toBe(t(8, 45) + 480);
    expect(withAbsences.vacationRemaining).toBe(before.vacationRemaining - 1);

    await saveCells(org.planer, [cell(week, "OCM", "ARZT", ""), cell("2026-11-17", "ABW", "ABW", ""), cell("2026-11-18", "ABW", "ABW", "")]);
    expect(await me()).toEqual(before);
  });
});

describe("Regel-Engine in der Matrix (Warnen statt Blockieren)", () => {
  it("speichert trotz ArbZG-, Kollisions- und Qualifikations-Verstößen und liefert Warnungen je Zelle", async () => {
    const d1 = "2026-11-23";
    const d2 = "2026-11-24";
    await saveCells(org.planer, [
      cell(d1, "OCM", "ARZT", "JaGei 07:00-19:00"), // > 10 Std.
      cell(d1, "LMC", "ARZT", "JaGei 18:00-22:00, RaNus"), // Doppelbuchung + fehlende Qualifikation
      cell(d2, "OCM", "ARZT", "JaGei ab 06:00"), // < 11 Std. Ruhezeit
    ]);
    expect(await db.prisma.assignment.count({ where: { date: { in: [d1, d2] } } })).toBe(4);
    const plan = await getWeekPlan(org.planer, d1);
    const warningsOf = (date: string, code: string, index: number) => plan.cells[cellKey(date, org.locationIds[code], "ARZT")].entries[index].warnings.join(" | ");
    expect(warningsOf(d1, "OCM", 0)).toContain("mehr als 10 Std. pro Tag");
    expect(warningsOf(d1, "OCM", 0)).toContain("Doppelbuchung – gleichzeitig in LMC");
    expect(warningsOf(d1, "LMC", 0)).toContain("Ruhezeit");
    expect(warningsOf(d1, "LMC", 1)).toContain("Qualifikation Anästhesiepflege (A) passt nicht");
    expect(warningsOf(d2, "OCM", 0)).toContain("nur 8:00 Std. Ruhezeit");
  });

  it("warnt bei Einteilung an einem nicht verfügbaren Wochentag", async () => {
    await db.prisma.availability.create({ data: { organizationId: org.organizationId, employeeId: emp.KaSom.employeeId, weekday: 5, available: false } });
    await saveCells(org.planer, [cell("2026-11-27", "OCM", "PFLEGE", "KaSom")]);
    const v = await view("2026-11-27", "OCM", "PFLEGE");
    expect(v.entries[0].warnings).toEqual(["KaSom: an diesem Wochentag als nicht verfügbar gemeldet"]);
  });
});

describe("Veröffentlichung & Benachrichtigungen", () => {
  it("benachrichtigt eingeplante Mitarbeiter bei Veröffentlichung und bei späteren Änderungen eigener Dienste", async () => {
    const week = "2026-11-30";
    await saveCells(org.planer, [cell(week, "OCM", "ARZT", "JaGei"), cell(week, "OCM", "PFLEGE", "RaNus")]);
    expect((await listNotifications(emp.JaGei)).items).toEqual([]);
    expect((await getWeekPlan(org.planer, week)).published).toBe(false);

    expect(await publishWeek(org.planer, week)).toBe(2);
    expect((await getWeekPlan(org.planer, week)).published).toBe(true);
    const first = await listNotifications(emp.JaGei);
    expect(first.unread).toBe(1);
    expect(first.items[0]).toMatchObject({ type: "PLAN_VEROEFFENTLICHT", title: "Dienstplan KW 49 veröffentlicht", read: false });
    expect((await listNotifications(emp.UlBac)).items).toEqual([]);

    // Kurzfristige Änderung: JaGei raus, NiHay rein, RaNus unverändert
    await saveCells(org.planer, [cell(week, "OCM", "ARZT", "NiHay-13:00")]);
    const jagei = await listNotifications(emp.JaGei);
    expect(jagei.items[0]).toMatchObject({ type: "SCHICHT_GEAENDERT", body: "Dein Dienst am 30.11.2026 wurde geändert." });
    expect((await listNotifications(emp.NiHay)).items.map((n) => n.type)).toEqual(["SCHICHT_GEAENDERT"]);
    expect((await listNotifications(emp.RaNus)).items.map((n) => n.type)).toEqual(["PLAN_VEROEFFENTLICHT"]);

    // unverändertes Speichern erzeugt keine Benachrichtigung
    await saveCells(org.planer, [cell(week, "OCM", "ARZT", "NiHay-13:00")]);
    expect((await listNotifications(emp.NiHay)).items).toHaveLength(1);

    expect(await markNotificationsRead(emp.JaGei, [jagei.items[0].id])).toBe(1);
    expect((await listNotifications(emp.JaGei)).unread).toBe(1);
    expect(await markNotificationsRead(emp.JaGei)).toBe(1);
    expect((await listNotifications(emp.JaGei)).unread).toBe(0);

    // erneutes Veröffentlichen ist möglich
    expect(await publishWeek(org.planer, week)).toBe(2);
    expect(await db.prisma.publishedWeek.count({ where: { weekStart: week } })).toBe(1);
  });
});
