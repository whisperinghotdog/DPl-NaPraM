import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, createTestOrg, type TestDb, type TestOrg } from "@/test/db";
import type { Qualification } from "@/lib/domain/constants";
import { ValidationError } from "../context";
import { getDashboard, getMyShifts } from "../me";
import { listNotifications } from "../notifications";
import { cellKey, getWeekPlan, publishWeek, saveCells, type CellInput } from "../plan";
import {
  createAbsenceRequest,
  createSwapRequest,
  createWishRequest,
  decideRequest,
  getAvailability,
  listMyRequests,
  listOpenRequests,
  listSwapCandidates,
  respondToSwap,
  setAvailability,
} from "../requests";
import { deleteTemplate, listTemplates, rolloutTemplate, saveWeekAsTemplate } from "../templates";

const MON = "2026-11-09";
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
    ["MoKol", "A"],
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

describe("Wochenvorlagen & Rollout", () => {
  it("speichert eine Standardwoche und überträgt sie mit einem Aufruf auf zukünftige Wochen", async () => {
    await saveCells(org.planer, [
      cell("2026-11-09", "OCM", "META", "Buchberger 08:00-14:00"),
      cell("2026-11-09", "OCM", "ARZT", "JaGei"),
      cell("2026-11-11", "LMC", "PFLEGE", "RaNus bis 12"),
      cell("2026-11-10", "ABW", "ABW", "MoKol-U"),
    ]);
    const id = await saveWeekAsTemplate(org.planer, " Standardwoche ", "2026-11-11");
    expect(await listTemplates(org.planer)).toEqual([{ id, name: "Standardwoche", cellCount: 3 }]);

    // Zielwoche enthält Altbestand, der ersetzt wird
    await saveCells(org.planer, [cell("2027-01-05", "KLE", "ARZT", "NiHay")]);
    expect(await rolloutTemplate(org.planer, id, "2027-01-06", 3)).toBe(9);

    for (const monday of ["2027-01-04", "2027-01-11", "2027-01-18"]) {
      const plan = await getWeekPlan(org.planer, monday);
      expect(Object.keys(plan.cells).sort()).toEqual(
        [cellKey(monday, org.locationIds.OCM, "META"), cellKey(monday, org.locationIds.OCM, "ARZT"), cellKey(plan.dates[2], org.locationIds.LMC, "PFLEGE")].sort(),
      );
      expect(plan.cells[cellKey(monday, org.locationIds.OCM, "ARZT")].entries[0].time).toBe("07:30–14:00");
    }
    expect(await db.prisma.assignment.count({ where: { date: { gte: "2027-01-04", lte: "2027-01-24" } } })).toBe(6);
    expect(await db.prisma.absence.count({ where: { date: { gte: "2027-01-04" } } })).toBe(0);
  });

  it("überschreibt gleichnamige Vorlagen, validiert Eingaben und löscht Vorlagen", async () => {
    await saveCells(org.planer, [cell("2026-11-11", "LMC", "PFLEGE", "")]);
    const id = await saveWeekAsTemplate(org.planer, "Standardwoche", MON);
    expect(await listTemplates(org.planer)).toEqual([{ id, name: "Standardwoche", cellCount: 2 }]);
    await expect(saveWeekAsTemplate(org.planer, "  ", MON)).rejects.toThrow(ValidationError);
    await expect(rolloutTemplate(org.planer, id, MON, 0)).rejects.toThrow("zwischen 1 und 52");
    await expect(rolloutTemplate(org.planer, "fehlt", MON, 1)).rejects.toThrow("nicht gefunden");
    const empty = await saveWeekAsTemplate(org.planer, "Leer", "2028-01-03");
    expect((await listTemplates(org.planer)).find((t) => t.id === empty)?.cellCount).toBe(0);
    await deleteTemplate(org.planer, empty);
    await deleteTemplate(org.planer, id);
    expect(await listTemplates(org.planer)).toEqual([]);
    await saveCells(org.planer, [cell("2026-11-10", "ABW", "ABW", "")]);
  });
});

describe("Antrags-Inbox & Selbstbestimmungs-Workflows", () => {
  it("Urlaubsantrag: Genehmigung bucht Abwesenheiten (nur Werktage) und informiert den Mitarbeiter", async () => {
    const id = await createAbsenceRequest(emp.RaNus, { type: "URLAUB", dateFrom: "2026-12-11", dateTo: "2026-12-14", note: " Kurzurlaub " });
    const inbox = await listOpenRequests(org.planer);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ id, type: "URLAUB", status: "OFFEN", kuerzel: "RaNus", dateFrom: "2026-12-11", dateTo: "2026-12-14", note: "Kurzurlaub" });
    expect((await listNotifications(org.planer)).items[0]).toMatchObject({ type: "ANTRAG_NEU", body: "Urlaub 11.12.2026–14.12.2026" });

    await decideRequest(org.planer, id, true, "Gute Erholung");
    expect(await listOpenRequests(org.planer)).toEqual([]);
    const absences = await db.prisma.absence.findMany({ where: { requestId: id }, orderBy: { date: "asc" } });
    expect(absences.map((a) => [a.date, a.type, a.creditedMinutes])).toEqual([
      ["2026-12-11", "U", 480],
      ["2026-12-14", "U", 480],
    ]);
    const plan = await getWeekPlan(org.planer, "2026-12-11");
    expect(plan.absences).toEqual([{ date: "2026-12-11", employeeId: emp.RaNus.employeeId, kuerzel: "RaNus", type: "U", fromRequest: true }]);
    expect((await listNotifications(emp.RaNus)).items[0]).toMatchObject({
      type: "ANTRAG_BEARBEITET",
      title: "Antrag genehmigt",
      body: "Urlaub 11.12.2026–14.12.2026 wurde genehmigt. Hinweis: Gute Erholung",
    });
    expect((await listMyRequests(emp.RaNus)).own[0]).toMatchObject({ status: "GENEHMIGT", decisionNote: "Gute Erholung" });
    await expect(decideRequest(org.planer, id, false)).rejects.toThrow("bereits bearbeitet");
  });

  it("FZA-Antrag: Genehmigung bucht -FZA ohne Gutschrift; Ablehnung bucht nichts", async () => {
    const fza = await createAbsenceRequest(emp.MoKol, { type: "FZA", dateFrom: "2026-12-15", dateTo: "2026-12-15" });
    const rejected = await createAbsenceRequest(emp.MoKol, { type: "URLAUB", dateFrom: "2026-12-16", dateTo: "2026-12-16" });
    await decideRequest(org.planer, fza, true);
    await decideRequest(org.planer, rejected, false);
    expect((await db.prisma.absence.findMany({ where: { employeeId: emp.MoKol.employeeId } })).map((a) => [a.date, a.type, a.creditedMinutes])).toEqual([["2026-12-15", "FZA", 0]]);
    expect((await listNotifications(emp.MoKol)).items[0]).toMatchObject({ title: "Antrag abgelehnt", body: "Urlaub 16.12.2026 wurde abgelehnt." });
  });

  it("validiert Anträge", async () => {
    await expect(createAbsenceRequest(emp.RaNus, { type: "URLAUB", dateFrom: "2026-12-14", dateTo: "2026-12-11" })).rejects.toThrow("Enddatum");
    await expect(createAbsenceRequest(emp.RaNus, { type: "URLAUB", dateFrom: "x", dateTo: "y" })).rejects.toThrow("Ungültiges Datum");
    await expect(createAbsenceRequest(emp.RaNus, { type: "URLAUB", dateFrom: "2026-01-01", dateTo: "2026-06-01" })).rejects.toThrow("zu lang");
    await expect(createAbsenceRequest(emp.RaNus, { type: "WUNSCH" as "URLAUB", dateFrom: MON, dateTo: MON })).rejects.toThrow("Antragstyp");
    await expect(createWishRequest(emp.RaNus, { date: MON, locationId: "fremd" })).rejects.toThrow("Unbekannter Standort");
    await expect(createAbsenceRequest(org.planer, { type: "URLAUB", dateFrom: MON, dateTo: MON })).rejects.toThrow("kein Mitarbeiter zugeordnet");
  });

  it("Wunschdienst: Genehmigung trägt den Mitarbeiter in die passende Zeile des Standorts ein", async () => {
    const date = "2026-12-17";
    await saveCells(org.planer, [cell(date, "LMC", "PFLEGE", "UlBac")]);
    const wish = await createWishRequest(emp.RaNus, { date, locationId: org.locationIds.LMC, note: "gerne LMC" });
    const doctorWish = await createWishRequest(emp.PeLan, { date, locationId: org.locationIds.LMC });
    const noLocation = await createWishRequest(emp.NiHay, { date });
    expect((await listOpenRequests(org.planer)).map((r) => [r.type, r.kuerzel, r.locationCode])).toEqual([
      ["WUNSCH", "RaNus", "LMC"],
      ["WUNSCH", "PeLan", "LMC"],
      ["WUNSCH", "NiHay", null],
    ]);
    await decideRequest(org.planer, wish, true);
    await decideRequest(org.planer, doctorWish, true);
    await decideRequest(org.planer, noLocation, true);
    const plan = await getWeekPlan(org.planer, date);
    expect(plan.cells[cellKey(date, org.locationIds.LMC, "PFLEGE")].text).toBe("UlBac, RaNus");
    expect(plan.cells[cellKey(date, org.locationIds.LMC, "ARZT")].text).toBe("PeLan");
    expect(await db.prisma.assignment.count({ where: { date, employeeId: emp.NiHay.employeeId } })).toBe(0);

    // bereits eingeteilt -> kein doppelter Eintrag
    const again = await createWishRequest(emp.RaNus, { date, locationId: org.locationIds.LMC });
    await decideRequest(org.planer, again, true);
    expect((await getWeekPlan(org.planer, date)).cells[cellKey(date, org.locationIds.LMC, "PFLEGE")].text).toBe("UlBac, RaNus");
  });

  it("Allgemeine Verfügbarkeiten je Wochentag", async () => {
    expect((await getAvailability(emp.UlBac)).map((a) => a.available)).toEqual([true, true, true, true, true, false, false]);
    await setAvailability(emp.UlBac, { weekday: 3, available: false, note: " Kita " });
    await setAvailability(emp.UlBac, { weekday: 6, available: true });
    await setAvailability(emp.UlBac, { weekday: 3, available: false, note: "Kita zu" });
    const stored = await getAvailability(emp.UlBac);
    expect(stored[2]).toEqual({ weekday: 3, available: false, note: "Kita zu" });
    expect(stored[5].available).toBe(true);
    await expect(setAvailability(emp.UlBac, { weekday: 8, available: true })).rejects.toThrow("Wochentag");
    await setAvailability(emp.UlBac, { weekday: 3, available: true });
  });
});

describe("Digitaler Schichttausch", () => {
  const date = "2026-12-21";

  it("bietet nur qualifizierte, freie Kollegen an", async () => {
    await saveCells(org.planer, [
      cell(date, "OCM", "ARZT", "JaGei-13:00 Einarb."),
      cell(date, "OCM", "PFLEGE", "RaNus"),
      cell(date, "LMC", "PFLEGE", "UlBac"),
      cell(date, "ABW", "ABW", "PeLan-K"),
    ]);
    // Ärzte: NiHay frei, PeLan krank; Pflege/Verwaltung nicht qualifiziert
    expect((await listSwapCandidates(emp.JaGei, date, org.locationIds.OCM)).map((c) => c.kuerzel)).toEqual(["NiHay"]);
    // Pflege: UlBac ist bereits eingeteilt -> nur MoKol
    expect((await listSwapCandidates(emp.RaNus, date, org.locationIds.OCM)).map((c) => c.kuerzel)).toEqual(["MoKol"]);
    expect(await listSwapCandidates(emp.NiHay, date, org.locationIds.OCM)).toEqual([]);
  });

  it("Anfrage -> Zusage des Kollegen -> Freigabe durch den Planer -> Plan wird getauscht", async () => {
    await expect(createSwapRequest(emp.NiHay, { date, locationId: org.locationIds.OCM, swapWithId: emp.JaGei.employeeId })).rejects.toThrow("keine Schicht");
    await expect(createSwapRequest(emp.JaGei, { date, locationId: org.locationIds.OCM, swapWithId: emp.RaNus.employeeId })).rejects.toThrow("nicht qualifiziert");

    const id = await createSwapRequest(emp.JaGei, { date, locationId: org.locationIds.OCM, swapWithId: emp.NiHay.employeeId, note: "Arzttermin" });
    expect(await listOpenRequests(org.planer)).toEqual([]); // noch nicht beim Planer
    expect((await listNotifications(emp.NiHay)).items[0]).toMatchObject({
      type: "TAUSCH_ANFRAGE",
      body: "JaGei möchte die Schicht am 21.12.2026 in OCM (07:30–13:00) an dich abgeben.",
    });
    const incoming = (await listMyRequests(emp.NiHay)).incomingSwaps;
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ id, status: "WARTET_KOLLEGE", kuerzel: "JaGei", swapWithKuerzel: "NiHay", locationCode: "OCM" });

    await expect(respondToSwap(emp.PeLan, id, true)).rejects.toThrow("nicht gefunden");
    await respondToSwap(emp.NiHay, id, true);
    expect((await listOpenRequests(org.planer)).map((r) => [r.type, r.kuerzel, r.swapWithKuerzel])).toEqual([["TAUSCH", "JaGei", "NiHay"]]);

    await decideRequest(org.planer, id, true);
    const plan = await getWeekPlan(org.planer, date);
    const cellView = plan.cells[cellKey(date, org.locationIds.OCM, "ARZT")];
    expect(cellView.text).toBe("NiHay-13:00 Einarb.");
    expect(cellView.entries[0]).toMatchObject({ employeeId: emp.NiHay.employeeId, time: "07:30–13:00", tags: ["EINARB"] });
    expect(await db.prisma.assignment.count({ where: { date, employeeId: emp.JaGei.employeeId } })).toBe(0);
    expect((await listNotifications(emp.JaGei)).items[0]).toMatchObject({ title: "Antrag genehmigt", body: "Schichttausch 21.12.2026 wurde genehmigt." });
    expect((await listNotifications(emp.NiHay)).items[0].title).toBe("Antrag genehmigt");
  });

  it("Absage des Kollegen beendet den Tausch; Planer kann ablehnen; verschwundene Schicht wird gemeldet", async () => {
    const declined = await createSwapRequest(emp.RaNus, { date, locationId: org.locationIds.OCM, swapWithId: emp.MoKol.employeeId });
    await respondToSwap(emp.MoKol, declined, false);
    expect((await listMyRequests(emp.RaNus)).own[0]).toMatchObject({ status: "ABGELEHNT", decisionNote: "Vom Kollegen abgelehnt" });
    expect((await listNotifications(emp.RaNus)).items[0].title).toBe("Tauschanfrage abgelehnt");

    const rejected = await createSwapRequest(emp.RaNus, { date, locationId: org.locationIds.OCM, swapWithId: emp.MoKol.employeeId });
    await respondToSwap(emp.MoKol, rejected, true);
    await decideRequest(org.planer, rejected, false);
    expect((await getWeekPlan(org.planer, date)).cells[cellKey(date, org.locationIds.OCM, "PFLEGE")].text).toBe("RaNus");

    const stale = await createSwapRequest(emp.RaNus, { date, locationId: org.locationIds.OCM, swapWithId: emp.MoKol.employeeId });
    await respondToSwap(emp.MoKol, stale, true);
    await saveCells(org.planer, [cell(date, "OCM", "PFLEGE", "")]);
    await expect(decideRequest(org.planer, stale, true)).rejects.toThrow("existiert nicht mehr");
    await decideRequest(org.planer, stale, false);
  });
});

describe("Persönliches Dashboard", () => {
  it("zeigt veröffentlichte Dienste, Stundenkonto und Resturlaub", async () => {
    const week = "2027-03-01";
    const me = await org.addEmployee("ThWeb", "F", { accountStart: week, openingBalanceMinutes: 60, vacationDaysPerYear: 28 });
    await saveCells(org.planer, [
      cell("2027-03-01", "OCM", "ARZT", "ThWeb"),
      cell("2027-03-02", "LMC", "ARZT", "ThWeb-13:00 HO"),
      cell("2027-03-03", "ABW", "ABW", "ThWeb-U"),
      cell("2027-03-08", "OCM", "ARZT", "ThWeb"),
    ]);

    // unveröffentlicht: Mitarbeiter sieht noch keine Dienste
    expect((await getDashboard(me, "2027-03-01")).shifts).toEqual([]);
    await publishWeek(org.planer, week);

    const dashboard = await getDashboard(me, "2027-03-02");
    expect(dashboard.employee).toMatchObject({ kuerzel: "ThWeb", qualificationLabel: "Facharzt", weeklyTargetHours: 40, vacationDaysPerYear: 28 });
    // nur die veröffentlichte Woche, ab heute
    expect(dashboard.shifts).toEqual([
      { date: "2027-03-02", locationId: org.locationIds.LMC, locationCode: "LMC", locationName: "LMC", startMinutes: 450, endMinutes: 780, netMinutes: 330, tags: ["HO"], cancelledOn: null },
    ]);
    expect(dashboard.absences).toEqual([{ date: "2027-03-03", type: "U" }]);
    // Soll bis heute: 2 Tage x 8 Std.; Ist: 7:30 + 5:30; Übertrag +1:00
    expect(dashboard.account).toMatchObject({ targetMinutes: 960, workedMinutes: 780, balanceMinutes: 60 + 780 - 960, vacationTaken: 1, vacationRemaining: 27 });
    expect(dashboard.locations).toHaveLength(21);

    expect((await getMyShifts(me, "2027-03-01", "2027-03-14")).map((s) => s.date)).toEqual(["2027-03-01", "2027-03-02"]);
    await expect(getDashboard(org.planer, "2027-03-02")).rejects.toThrow("kein Mitarbeiter zugeordnet");
  });
});
