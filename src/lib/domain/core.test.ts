import { describe, expect, it } from "vitest";
import {
  HS_LOCATION_CODES,
  LOCATION_SEEDS,
  QUALIFICATIONS,
  QUALIFICATION_LABELS,
  ROLES,
  SHIFT_TYPE_SEEDS,
  isQualification,
  isRole,
  rowForQualification,
} from "./constants";
import { appendEntry, buildColumns, composeGroupText, isTypingKey, moveEntry, moveSelection, removeEntry, splitGroupText } from "./grid";
import { netShiftMinutes } from "./hours";
import { parseEntry, resolveTimes } from "./parser";
import { ForbiddenError, PERMISSIONS, UnauthorizedError, assertCan, can, homePathFor } from "./rbac";
import { allowedQualifications } from "./rules";
import {
  addDays,
  datesBetween,
  diffDays,
  formatDate,
  formatDayLabel,
  formatDuration,
  formatTime,
  isIsoDate,
  isWorkday,
  isoWeek,
  mondayOf,
  parseTime,
  todayIso,
  weekDates,
  weekdayOf,
} from "./time";

describe("Qualifikationen und Rollen", () => {
  it("kennt die 5 Qualifikationen A, F, H, S, V", () => {
    expect(QUALIFICATIONS).toEqual(["A", "F", "H", "S", "V"]);
    expect(QUALIFICATION_LABELS).toEqual({ A: "Anästhesiepflege", F: "Facharzt", H: "Honorararzt", S: "Student", V: "Verwaltung" });
    expect(isQualification("A")).toBe(true);
    expect(isQualification("X")).toBe(false);
    expect(QUALIFICATIONS.map(rowForQualification)).toEqual(["PFLEGE", "ARZT", "ARZT", "PFLEGE", "PFLEGE"]);
  });

  it("kennt die 3 Zugriffsstufen", () => {
    expect(ROLES).toEqual(["ADMIN", "PLANER", "MITARBEITER"]);
    expect(isRole("PLANER")).toBe(true);
    expect(isRole("ROOT")).toBe(false);
  });
});

describe("21 Standorte", () => {
  it("enthält die 19 OP-Standorte plus PRS und VWT", () => {
    const op = LOCATION_SEEDS.filter((l) => l.kind === "OP").map((l) => l.code);
    expect(op).toEqual(["OCM", "LMC", "IMP1", "IMP2", "IMP3", "IMP4", "IMP", "BBM", "DES", "KLE", "MUD", "BUC", "STE", "ENG", "LIS", "DER", "ART", "AAI", "SCH"]);
    expect(LOCATION_SEEDS.filter((l) => l.kind !== "OP").map((l) => l.code)).toEqual(["PRS", "VWT"]);
    expect(LOCATION_SEEDS).toHaveLength(21);
    expect(new Set(LOCATION_SEEDS.map((l) => l.code)).size).toBe(21);
  });
});

describe("53 Dienst-Typen", () => {
  it("umfasst genau 53 eindeutige Kombinationen aus Standort und Qualifikation", () => {
    expect(SHIFT_TYPE_SEEDS).toHaveLength(53);
    expect(new Set(SHIFT_TYPE_SEEDS.map((s) => `${s.locationCode}|${s.qualification}`)).size).toBe(53);
    const count = (q: string) => SHIFT_TYPE_SEEDS.filter((s) => s.qualification === q).length;
    expect({ A: count("A"), F: count("F"), H: count("H"), S: count("S"), V: count("V") }).toEqual({ A: 20, F: 20, H: 6, S: 6, V: 1 });
    expect(SHIFT_TYPE_SEEDS.filter((s) => s.qualification === "H").map((s) => s.locationCode)).toEqual([...HS_LOCATION_CODES]);
  });

  it.each(SHIFT_TYPE_SEEDS.map((s) => [`${s.locationCode}/${s.qualification}`, s] as const))(
    "Dienst-Typ %s: gültiger Standort, passende Zeile, plausible Standardzeiten und Netto-Stunden",
    (_label, seed) => {
      const location = LOCATION_SEEDS.find((l) => l.code === seed.locationCode);
      expect(location).toBeDefined();
      const row = rowForQualification(seed.qualification);
      expect(allowedQualifications(row, location!.kind)).toContain(seed.qualification);
      expect(seed.startMinutes).toBeGreaterThanOrEqual(6 * 60);
      expect(seed.endMinutes).toBeGreaterThan(seed.startMinutes);
      const gross = seed.endMinutes - seed.startMinutes;
      const net = netShiftMinutes(seed.startMinutes, seed.endMinutes);
      expect(net).toBe(gross - (gross >= 540 ? 45 : gross >= 360 ? 30 : 0));
      expect(net).toBeLessThanOrEqual(600);

      // Jeder Dienst-Typ funktioniert mit allen Zeitmodifikatoren des Parsers.
      const defaults = { defaultStart: seed.startMinutes, defaultEnd: seed.endMinutes, opEnd: 14 * 60 };
      expect(resolveTimes(parseEntry("JaGei"), defaults)).toEqual({ start: seed.startMinutes, end: 14 * 60, errors: [] });
      expect(resolveTimes(parseEntry("JaGei-13:00"), defaults)).toEqual({ start: seed.startMinutes, end: 13 * 60, errors: [] });
      expect(resolveTimes(parseEntry("JaGei bis 12"), defaults)).toEqual({ start: seed.startMinutes, end: 12 * 60, errors: [] });
      expect(resolveTimes(parseEntry("JaGei ab 06:15"), defaults)).toEqual({ start: 6 * 60 + 15, end: 14 * 60, errors: [] });
      expect(resolveTimes(parseEntry("JaGei ab 06:15"), { ...defaults, opEnd: null })).toEqual({ start: 6 * 60 + 15, end: seed.endMinutes, errors: [] });
    },
  );
});

describe("RBAC", () => {
  it("Admin hat Vollzugriff", () => {
    for (const permission of PERMISSIONS) expect(can("ADMIN", permission)).toBe(true);
  });

  it("Planer: Matrix & Freigaben, aber keine Stammdaten-/Mandantenverwaltung", () => {
    expect(PERMISSIONS.filter((p) => can("PLANER", p))).toEqual([
      "employees:read",
      "plan:read",
      "plan:write",
      "plan:publish",
      "templates:manage",
      "requests:decide",
      "self:read",
      "self:request",
    ]);
  });

  it("Mitarbeiter: nur eigener Plan & Anträge", () => {
    expect(PERMISSIONS.filter((p) => can("MITARBEITER", p))).toEqual(["self:read", "self:request"]);
  });

  it("assertCan wirft ForbiddenError", () => {
    expect(() => assertCan("PLANER", "plan:write")).not.toThrow();
    expect(() => assertCan("MITARBEITER", "plan:write")).toThrow(ForbiddenError);
    expect(new ForbiddenError("plan:write").message).toBe("Keine Berechtigung: plan:write");
    expect(new UnauthorizedError().name).toBe("UnauthorizedError");
  });

  it("leitet je Rolle auf die passende Startseite", () => {
    expect(ROLES.map(homePathFor)).toEqual(["/plan", "/plan", "/me"]);
  });
});

describe("Zeit- und Datumshelfer", () => {
  it("parst und formatiert Uhrzeiten", () => {
    expect(parseTime("13")).toBe(780);
    expect(parseTime(" 6.15 ")).toBe(375);
    expect(parseTime("24:00")).toBe(1440);
    expect(parseTime("13 Uhr")).toBe(780);
    expect(parseTime("24:01")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(formatTime(375)).toBe("06:15");
    expect(formatDuration(125)).toBe("2:05");
    expect(formatDuration(-90)).toBe("-1:30");
  });

  it("rechnet mit ISO-Tagen", () => {
    expect(isIsoDate("2026-11-09")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("9.11.2026")).toBe(false);
    expect(() => addDays("kaputt", 1)).toThrow("Ungültiges Datum");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(diffDays("2026-11-09", "2026-11-16")).toBe(7);
    expect(weekdayOf("2026-11-09")).toBe(1);
    expect(weekdayOf("2026-11-15")).toBe(7);
    expect(isWorkday("2026-11-13")).toBe(true);
    expect(isWorkday("2026-11-14")).toBe(false);
    expect(mondayOf("2026-11-15")).toBe("2026-11-09");
    expect(weekDates("2026-11-09")).toEqual(["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"]);
    expect(weekDates("2026-11-09", 2)).toHaveLength(2);
    expect(datesBetween("2026-11-09", "2026-11-11")).toEqual(["2026-11-09", "2026-11-10", "2026-11-11"]);
    expect(datesBetween("2026-11-11", "2026-11-09")).toEqual([]);
    expect(formatDayLabel("2026-11-09")).toBe("Mo 09.11.");
    expect(formatDate("2026-11-09")).toBe("09.11.2026");
    expect(isoWeek("2026-11-09")).toBe(46);
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(todayIso(new Date(2026, 10, 9, 23, 30))).toBe("2026-11-09");
    expect(isIsoDate(todayIso())).toBe(true);
  });
});

describe("Excel-Tastatursteuerung", () => {
  const pos = { row: 1, col: 1 };
  it("navigiert mit Pfeiltasten, Home und End innerhalb der Grenzen", () => {
    expect(moveSelection(pos, { key: "ArrowUp" }, 3, 3)).toEqual({ row: 0, col: 1 });
    expect(moveSelection(pos, { key: "ArrowDown" }, 3, 3)).toEqual({ row: 2, col: 1 });
    expect(moveSelection(pos, { key: "ArrowLeft" }, 3, 3)).toEqual({ row: 1, col: 0 });
    expect(moveSelection(pos, { key: "ArrowRight" }, 3, 3)).toEqual({ row: 1, col: 2 });
    expect(moveSelection({ row: 0, col: 0 }, { key: "ArrowUp" }, 3, 3)).toEqual({ row: 0, col: 0 });
    expect(moveSelection({ row: 2, col: 2 }, { key: "ArrowRight" }, 3, 3)).toEqual({ row: 2, col: 2 });
    expect(moveSelection(pos, { key: "Home" }, 3, 3)).toEqual({ row: 1, col: 0 });
    expect(moveSelection(pos, { key: "End" }, 3, 3)).toEqual({ row: 1, col: 2 });
  });

  it("Tab läuft zeilenweise weiter, Enter nach unten – mit Shift jeweils zurück", () => {
    expect(moveSelection(pos, { key: "Tab" }, 3, 3)).toEqual({ row: 1, col: 2 });
    expect(moveSelection({ row: 1, col: 2 }, { key: "Tab" }, 3, 3)).toEqual({ row: 2, col: 0 });
    expect(moveSelection({ row: 1, col: 0 }, { key: "Tab", shiftKey: true }, 3, 3)).toEqual({ row: 0, col: 2 });
    expect(moveSelection({ row: 2, col: 2 }, { key: "Tab" }, 3, 3)).toEqual({ row: 2, col: 2 });
    expect(moveSelection({ row: 0, col: 0 }, { key: "Tab", shiftKey: true }, 3, 3)).toEqual({ row: 0, col: 0 });
    expect(moveSelection(pos, { key: "Enter" }, 3, 3)).toEqual({ row: 2, col: 1 });
    expect(moveSelection(pos, { key: "Enter", shiftKey: true }, 3, 3)).toEqual({ row: 0, col: 1 });
    expect(moveSelection(pos, { key: "a" }, 3, 3)).toBeNull();
  });

  it("erkennt direkte Texteingabe", () => {
    expect(isTypingKey({ key: "J" })).toBe(true);
    expect(isTypingKey({ key: "c", ctrlKey: true })).toBe(false);
    expect(isTypingKey({ key: "v", metaKey: true })).toBe(false);
    expect(isTypingKey({ key: "x", altKey: true })).toBe(false);
    expect(isTypingKey({ key: "Escape" })).toBe(false);
  });
});

describe("Spalten-Gruppierung", () => {
  const locations = [
    { id: "1", code: "OCM", name: "OCM", groupName: null },
    { id: "2", code: "BUC", name: "Buchberger", groupName: "B / D / E" },
    { id: "3", code: "KLE", name: "KLE", groupName: null },
    { id: "4", code: "DES", name: "Desmyttére", groupName: "B / D / E" },
    { id: "5", code: "ENG", name: "Engelschalk", groupName: "B / D / E" },
  ];

  it("zeigt Einzelstandorte oder kompakte Sammelspalten", () => {
    expect(buildColumns(locations, false).map((c) => c.label)).toEqual(["OCM", "BUC", "KLE", "DES", "ENG"]);
    const grouped = buildColumns(locations, true);
    expect(grouped.map((c) => c.label)).toEqual(["OCM", "B / D / E", "KLE"]);
    expect(grouped[1].members.map((m) => m.code)).toEqual(["BUC", "DES", "ENG"]);
    expect(grouped[1].key).toBe("group:B / D / E");
  });

  it("fasst Zellentexte einer Sammelspalte zusammen und zerlegt sie wieder", () => {
    const codes = ["BUC", "DES", "ENG"];
    expect(composeGroupText(codes, ["JaGei", "", "RaNus-13:00"])).toBe("BUC: JaGei | ENG: RaNus-13:00");
    expect(composeGroupText(codes, [])).toBe("");
    expect(composeGroupText(["OCM"], ["JaGei"])).toBe("JaGei");
    expect(composeGroupText(["OCM"], [])).toBe("");
    expect(splitGroupText("BUC: JaGei | ENG: RaNus-13:00", codes)).toEqual(["JaGei", "", "RaNus-13:00"]);
    expect(splitGroupText("JaGei | des: UlBac | SaHei\nENG:", codes)).toEqual(["JaGei", "UlBac, SaHei", ""]);
    expect(splitGroupText("XYZ: JaGei", codes)).toEqual(["XYZ: JaGei", "", ""]);
    expect(splitGroupText(" JaGei ", ["OCM"])).toEqual(["JaGei"]);
  });
});

describe("Drag-and-Drop von Schichten", () => {
  it("verschiebt oder kopiert einen Eintrag zwischen Zellen", () => {
    expect(moveEntry("JaGei-13:00, RaNus", 0, "UlBac")).toEqual({ source: "RaNus", target: "UlBac, JaGei-13:00" });
    expect(moveEntry("JaGei-13:00, RaNus", 1, "")).toEqual({ source: "JaGei-13:00", target: "RaNus" });
    expect(moveEntry("JaGei", 0, "UlBac", [], true)).toEqual({ source: "JaGei", target: "UlBac, JaGei" });
    expect(moveEntry("JaGei", 5, "UlBac")).toEqual({ source: "JaGei", target: "UlBac" });
    expect(removeEntry("JaGei, RaNus, UlBac", 1)).toBe("JaGei, UlBac");
    expect(appendEntry("JaGei", "  ")).toBe("JaGei");
  });
});
