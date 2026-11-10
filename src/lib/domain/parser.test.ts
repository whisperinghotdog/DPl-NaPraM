import { describe, expect, it } from "vitest";
import { formatEntry, parseCell, parseEntry, parseMeta, resolveTimes, splitEntries, type KnownEmployee } from "./parser";

const employees: KnownEmployee[] = [
  { id: "e1", kuerzel: "JaGei" },
  { id: "e2", kuerzel: "RaNus" },
  { id: "e3", kuerzel: "UlBac" },
  { id: "e4", kuerzel: "SaHei" },
  { id: "e5", kuerzel: "NiHay" },
  { id: "e6", kuerzel: "MoKol" },
];

const t = (h: number, m = 0) => h * 60 + m;

describe("Inline-Kürzel-Erkennung", () => {
  it("zerlegt einen Eintrag in Mitarbeiter-ID, Zeitmodifikator, Status und Tags", () => {
    const entry = parseEntry("JaGei ab 07:00 bis 13:00 Einarb.", employees);
    expect(entry).toMatchObject({ kuerzel: "JaGei", employeeId: "e1", start: t(7), end: t(13), absence: null, tags: ["EINARB"], errors: [] });
  });

  it("erkennt Kürzel unabhängig von Groß-/Kleinschreibung und normalisiert sie", () => {
    expect(parseEntry("jagei", employees)).toMatchObject({ kuerzel: "JaGei", employeeId: "e1", errors: [] });
  });

  it("meldet unbekannte Kürzel, ohne zu werfen", () => {
    const entry = parseEntry("XxYyy-13:00", employees);
    expect(entry.kuerzel).toBe("XxYyy");
    expect(entry.employeeId).toBeNull();
    expect(entry.end).toBe(t(13));
    expect(entry.errors).toEqual(["Unbekanntes Kürzel: XxYyy"]);
  });

  it("meldet Einträge ohne Kürzel", () => {
    expect(parseEntry("bis 12", employees).errors).toEqual(["Kein Mitarbeiter-Kürzel erkannt"]);
    expect(parseEntry("Hallo", employees).errors).toEqual(["Kein Mitarbeiter-Kürzel erkannt", "Nicht erkannt: „Hallo“"]);
  });

  it("meldet nicht erkannte Reste", () => {
    expect(parseEntry("JaGei ??? 3", employees).errors).toEqual(["Nicht erkannt: „???“", "Nicht erkannt: „3“"]);
  });

  it("trennt mehrere Einträge an Trennzeichen und an jedem weiteren Kürzel", () => {
    expect(splitEntries("JaGei-13:00, RaNus bis 12; UlBac\nSaHei + NiHay | MoKol", employees)).toEqual([
      "JaGei-13:00",
      "RaNus bis 12",
      "UlBac",
      "SaHei",
      "NiHay",
      "MoKol",
    ]);
    expect(splitEntries("JaGei-13:00 RaNus bis 12 XxYyy Hosp.", employees)).toEqual(["JaGei-13:00", "RaNus bis 12", "XxYyy Hosp."]);
    expect(splitEntries("  ,, ")).toEqual([]);
    expect(splitEntries("abgemeldet am 3.11. JaGei", employees)).toEqual(["abgemeldet am 3.11. JaGei"]);
  });

  it("parst eine komplette Zelle", () => {
    const cell = parseCell("JaGei-13:00, RaNus bis 12, UlBac ab 06:15", employees);
    expect(cell.entries.map((e) => [e.employeeId, e.start, e.end])).toEqual([
      ["e1", null, t(13)],
      ["e2", null, t(12)],
      ["e3", t(6, 15), null],
    ]);
    expect(cell.cancelledOn).toBeNull();
    expect(parseCell("").entries).toEqual([]);
  });
});

describe("Endzeit-Modifikator", () => {
  it.each([
    ["JaGei-13:00", t(13)],
    ["JaGei -13", t(13)],
    ["JaGei–13.30", t(13, 30)],
    ["RaNus bis 12", t(12)],
    ["RaNus bis 12:45", t(12, 45)],
    ["RaNus bis12 Uhr", t(12)],
    ["RaNus -14h", t(14)],
  ])("%s setzt das Dienstende", (text, end) => {
    const entry = parseEntry(text, employees);
    expect(entry.errors).toEqual([]);
    expect(entry.start).toBeNull();
    expect(entry.end).toBe(end);
  });

  it("übernimmt die Standard-Startzeit des Standorts", () => {
    const entry = parseEntry("JaGei-13:00", employees);
    expect(resolveTimes(entry, { defaultStart: t(7, 30), defaultEnd: t(15, 30), opEnd: t(15) })).toEqual({ start: t(7, 30), end: t(13), errors: [] });
  });

  it("meldet ungültige Uhrzeiten", () => {
    expect(parseEntry("JaGei-25:00", employees)).toMatchObject({ end: null, errors: ["Ungültige Uhrzeit (-25:00)"] });
    expect(parseEntry("JaGei bis 12:75", employees).errors).toEqual(["Ungültige Uhrzeit (bis 12:75)"]);
    expect(parseEntry("JaGei bis 24:30", employees).errors).toEqual(["Ungültige Uhrzeit (bis 24:30)"]);
  });
});

describe("Startzeit-Modifikator", () => {
  it.each([
    ["UlBac ab 06:15", t(6, 15)],
    ["UlBac ab 6", t(6)],
    ["UlBac ab6.45", t(6, 45)],
  ])("%s überschreibt den Standardbeginn", (text, start) => {
    const entry = parseEntry(text, employees);
    expect(entry.errors).toEqual([]);
    expect(entry.start).toBe(start);
    expect(entry.end).toBeNull();
  });

  it("behält das geplante OP-Ende bei", () => {
    const entry = parseEntry("UlBac ab 06:15", employees);
    expect(resolveTimes(entry, { defaultStart: t(7), defaultEnd: t(15, 30), opEnd: t(14) })).toEqual({ start: t(6, 15), end: t(14), errors: [] });
  });

  it("fällt ohne OP-Ende auf das Standard-Ende zurück", () => {
    const entry = parseEntry("UlBac ab 06:15", employees);
    expect(resolveTimes(entry, { defaultStart: t(7), defaultEnd: t(15, 30), opEnd: null })).toEqual({ start: t(6, 15), end: t(15, 30), errors: [] });
  });

  it("unterstützt kombinierte Angaben und Zeitspannen", () => {
    expect(parseEntry("UlBac ab 7 bis 12", employees)).toMatchObject({ start: t(7), end: t(12), errors: [] });
    expect(parseEntry("UlBac 07:00-13:00", employees)).toMatchObject({ start: t(7), end: t(13), errors: [] });
    expect(parseEntry("UlBac 8 bis 12", employees)).toMatchObject({ start: t(8), end: t(12), errors: [] });
  });

  it("meldet Ende vor Beginn", () => {
    expect(parseEntry("UlBac 13:00-07:00", employees).errors).toEqual(["Dienstende liegt nicht nach dem Dienstbeginn"]);
    expect(resolveTimes({ start: t(16), end: null }, { defaultStart: t(7), defaultEnd: t(15), opEnd: null })).toEqual({
      start: t(16),
      end: t(16),
      errors: ["Dienstende liegt nicht nach dem Dienstbeginn"],
    });
  });
});

describe("Abwesenheits-Modifikator", () => {
  it.each([
    ["SaHei-U", "U"],
    ["NiHay-K", "K"],
    ["MoKol-FZA", "FZA"],
    ["MoKol-ZA", "FZA"],
    ["MoKol -fza", "FZA"],
    ["SaHei - u", "U"],
  ])("%s bucht den Status %s", (text, absence) => {
    const entry = parseEntry(text, employees);
    expect(entry.errors).toEqual([]);
    expect(entry.absence).toBe(absence);
    expect(entry.start).toBeNull();
    expect(entry.end).toBeNull();
  });

  it("verwechselt Abwesenheit nicht mit anderen Wörtern", () => {
    expect(parseEntry("SaHei-Urlaub", employees).absence).toBeNull();
    expect(parseEntry("SaHei-K2", employees).absence).toBeNull();
  });

  it("meldet Abwesenheit kombiniert mit Zeitangabe", () => {
    expect(parseEntry("SaHei-U bis 12", employees).errors).toEqual(["Abwesenheit und Zeitangabe schließen sich aus"]);
  });
});

describe("Zusatz-Tags", () => {
  it.each([
    ["JaGei Einarb.", "EINARB"],
    ["JaGei Einarb", "EINARB"],
    ["JaGei Einarbeitung", "EINARB"],
    ["JaGei-Einarb.", "EINARB"],
    ["JaGei Hosp.", "HOSP"],
    ["JaGei Hosp", "HOSP"],
    ["JaGei Hospitation", "HOSP"],
    ["JaGei (Hosp.)", "HOSP"],
    ["JaGei HO", "HO"],
    ["JaGei-HO", "HO"],
  ])("%s -> %s", (text, tag) => {
    const entry = parseEntry(text, employees);
    expect(entry.errors).toEqual([]);
    expect(entry.tags).toEqual([tag]);
  });

  it("kombiniert Tags mit Zeitmodifikatoren und entfernt Duplikate", () => {
    expect(parseEntry("JaGei-13:00 Einarb. HO Einarb.", employees)).toMatchObject({ end: t(13), tags: ["EINARB", "HO"], errors: [] });
  });

  it("erkennt „abgemeldet am …“ am Eintrag", () => {
    expect(parseEntry("JaGei abgemeldet am 12.11.", employees)).toMatchObject({ tags: ["ABGEMELDET"], cancelledOn: "12.11.", errors: [] });
    expect(parseEntry("JaGei abgemeldet am 12.11.2026", employees).cancelledOn).toBe("12.11.2026");
    expect(parseEntry("JaGei abgemeldet", employees)).toMatchObject({ tags: ["ABGEMELDET"], cancelledOn: "" });
  });

  it("wertet „abgemeldet am …“ ohne Kürzel als Absage der ganzen Zelle", () => {
    const cell = parseCell("JaGei, abgemeldet am 3.11.", employees);
    expect(cell.entries).toHaveLength(1);
    expect(cell.cancelledOn).toBe("3.11.");
    expect(parseCell("abgemeldet", employees)).toMatchObject({ entries: [], cancelledOn: "", errors: [] });
    expect(parseCell("abgemeldet am 3.11. xyz", employees).errors).toEqual(["Nicht erkannt: „xyz“"]);
  });
});

describe("OP-Kopfzeile (Operateur + Zeitspanne)", () => {
  it("liest Operateur und OP-Zeitspanne", () => {
    expect(parseMeta("Buchberger 08:00-14:00")).toEqual({ operateur: "Buchberger", opStart: t(8), opEnd: t(14), cancelledOn: null, errors: [] });
    expect(parseMeta("8 bis 12.30 Dr. Muster")).toMatchObject({ operateur: "Dr. Muster", opStart: t(8), opEnd: t(12, 30) });
  });

  it("erkennt die OP-Absage durch den Operateur", () => {
    expect(parseMeta("Buchberger 08:00-14:00 abgemeldet am 10.11.")).toMatchObject({ operateur: "Buchberger", cancelledOn: "10.11.", opEnd: t(14) });
    expect(parseMeta("abgemeldet")).toMatchObject({ operateur: "", cancelledOn: "" });
  });

  it("kommt mit fehlenden oder ungültigen Angaben zurecht", () => {
    expect(parseMeta("")).toEqual({ operateur: "", opStart: null, opEnd: null, cancelledOn: null, errors: [] });
    expect(parseMeta("Engelschalk")).toMatchObject({ operateur: "Engelschalk", opStart: null, opEnd: null });
    expect(parseMeta("Engelschalk 14:00-08:00")).toMatchObject({ opStart: null, opEnd: null, errors: ["Ungültige OP-Zeitspanne"] });
    expect(parseMeta("Engelschalk 25:00-26:00").errors).toEqual(["Ungültige OP-Zeitspanne"]);
    expect(parseMeta("Engelschalk 08:00-26:00").errors).toEqual(["Ungültige OP-Zeitspanne"]);
  });
});

describe("formatEntry", () => {
  it("serialisiert Einträge in kanonischer Form, die der Parser wieder versteht", () => {
    const samples = ["JaGei-13:00", "UlBac ab 06:15", "UlBac ab 07:00 bis 12:00", "SaHei-U", "JaGei Einarb. Hosp. HO", "JaGei abgemeldet am 12.11."];
    for (const sample of samples) {
      const parsed = parseEntry(sample, employees);
      expect(formatEntry(parsed)).toBe(sample);
    }
    expect(formatEntry({ kuerzel: null, start: null, end: null, absence: null, tags: ["ABGEMELDET"], cancelledOn: null })).toBe("abgemeldet am");
  });
});
