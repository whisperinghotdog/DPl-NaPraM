import { describe, expect, it } from "vitest";
import { allowedQualifications, evaluateRules, type RuleEmployee, type RuleInput, type RuleShift } from "./rules";

const t = (h: number, m = 0) => h * 60 + m;

const employees: RuleEmployee[] = [
  { id: "arzt", kuerzel: "JaGei", qualification: "F" },
  { id: "honorar", kuerzel: "PeLan", qualification: "H" },
  { id: "pflege", kuerzel: "RaNus", qualification: "A" },
  { id: "student", kuerzel: "KaSom", qualification: "S" },
  { id: "verwaltung", kuerzel: "AnVog", qualification: "V" },
];

let seq = 0;
function shift(partial: Partial<RuleShift> & Pick<RuleShift, "employeeId">): RuleShift {
  return {
    id: `s${++seq}`,
    date: "2026-11-09",
    start: t(7, 30),
    end: t(15, 30),
    row: "ARZT",
    locationKind: "OP",
    locationCode: "OCM",
    tags: [],
    ...partial,
  };
}

function run(shifts: RuleShift[], extra: Partial<RuleInput> = {}) {
  return evaluateRules({ shifts, absences: [], employees, ...extra });
}

const codes = (shifts: RuleShift[], extra: Partial<RuleInput> = {}) => run(shifts, extra).map((w) => w.code);

describe("Arbeitszeitgesetz-Prüfung", () => {
  it("erlaubt genau 10 Stunden Netto-Arbeitszeit", () => {
    expect(codes([shift({ employeeId: "arzt", start: t(7), end: t(17, 45) })])).toEqual([]);
  });

  it("warnt bei mehr als 10 Stunden täglicher Arbeitszeit", () => {
    const warnings = run([shift({ employeeId: "arzt", start: t(7), end: t(18) })]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ code: "MAX_TAGESARBEITSZEIT", employeeId: "arzt", date: "2026-11-09" });
    expect(warnings[0].message).toContain("JaGei: 10:15 Std.");
  });

  it("summiert mehrere Schichten eines Tages", () => {
    const result = codes([
      shift({ employeeId: "arzt", start: t(6), end: t(12) }),
      shift({ employeeId: "arzt", start: t(13), end: t(18, 30), locationCode: "LMC" }),
    ]);
    expect(result).toEqual(["MAX_TAGESARBEITSZEIT", "MAX_TAGESARBEITSZEIT"]);
  });

  it("warnt bei weniger als 11 Stunden Ruhezeit zwischen zwei Diensten", () => {
    const late = shift({ employeeId: "arzt", date: "2026-11-09", start: t(13), end: t(21) });
    const early = shift({ employeeId: "arzt", date: "2026-11-10", start: t(7), end: t(15) });
    const warnings = run([late, early]);
    expect(warnings.map((w) => [w.code, w.shiftId])).toEqual([
      ["RUHEZEIT", late.id],
      ["RUHEZEIT", early.id],
    ]);
    expect(warnings[0].message).toContain("nur 10:00 Std. Ruhezeit");
  });

  it("akzeptiert genau 11 Stunden Ruhezeit und längere Pausen über mehrere Tage", () => {
    expect(
      codes([
        shift({ employeeId: "arzt", date: "2026-11-09", start: t(12), end: t(20) }),
        shift({ employeeId: "arzt", date: "2026-11-10", start: t(7), end: t(15) }),
        shift({ employeeId: "arzt", date: "2026-11-12", start: t(6), end: t(14) }),
      ]),
    ).toEqual([]);
  });

  it("prüft die Ruhezeit je Mitarbeiter getrennt", () => {
    expect(
      codes([
        shift({ employeeId: "arzt", date: "2026-11-09", start: t(13), end: t(21) }),
        shift({ employeeId: "honorar", date: "2026-11-10", start: t(7), end: t(15) }),
      ]),
    ).toEqual([]);
  });
});

describe("Kollisions- & Qualifikations-Check", () => {
  it("warnt bei Doppelbuchung zur selben Zeit", () => {
    const a = shift({ employeeId: "arzt", start: t(7, 30), end: t(13), locationCode: "OCM" });
    const b = shift({ employeeId: "arzt", start: t(12), end: t(15), locationCode: "LMC" });
    const warnings = run([a, b]);
    expect(warnings.map((w) => w.code)).toEqual(["DOPPELBUCHUNG", "DOPPELBUCHUNG"]);
    expect(warnings[0].message).toContain("gleichzeitig in LMC (12:00–15:00)");
  });

  it("erlaubt direkt aufeinanderfolgende Schichten", () => {
    expect(
      codes([
        shift({ employeeId: "arzt", start: t(7, 30), end: t(12) }),
        shift({ employeeId: "arzt", start: t(12), end: t(15), locationCode: "LMC" }),
      ]),
    ).toEqual([]);
  });

  it.each([
    ["U", "Urlaub"],
    ["K", "Krank"],
    ["FZA", "Freizeitausgleich"],
  ] as const)("warnt bei Einteilung trotz Abwesenheit -%s", (type, label) => {
    const warnings = run([shift({ employeeId: "arzt" })], { absences: [{ employeeId: "arzt", date: "2026-11-09", type }] });
    expect(warnings).toHaveLength(1);
    expect(warnings[0].code).toBe("ABWESEND");
    expect(warnings[0].message).toBe(`JaGei: eingeteilt trotz ${label} (-${type})`);
  });

  it("ignoriert Abwesenheiten an anderen Tagen oder anderer Personen", () => {
    expect(
      codes([shift({ employeeId: "arzt" })], {
        absences: [
          { employeeId: "arzt", date: "2026-11-10", type: "U" },
          { employeeId: "pflege", date: "2026-11-09", type: "K" },
        ],
      }),
    ).toEqual([]);
  });

  it("kennt die erlaubten Qualifikationen je Zeile und Standortart", () => {
    expect(allowedQualifications("ARZT", "OP")).toEqual(["F", "H"]);
    expect(allowedQualifications("PFLEGE", "OP")).toEqual(["A", "S"]);
    expect(allowedQualifications("PFLEGE", "PRS")).toEqual(["A", "S"]);
    expect(allowedQualifications("ARZT", "VWT")).toEqual(["V"]);
  });

  it("akzeptiert passende Qualifikationen", () => {
    expect(
      codes([
        shift({ employeeId: "arzt", row: "ARZT" }),
        shift({ employeeId: "honorar", row: "ARZT" }),
        shift({ employeeId: "pflege", row: "PFLEGE" }),
        shift({ employeeId: "student", row: "PFLEGE" }),
        shift({ employeeId: "verwaltung", row: "PFLEGE", locationKind: "VWT", locationCode: "VWT" }),
      ]),
    ).toEqual([]);
  });

  it("warnt bei fehlender Rollen-Qualifikation", () => {
    const warnings = run([
      shift({ employeeId: "pflege", row: "ARZT" }),
      shift({ employeeId: "arzt", row: "PFLEGE" }),
      shift({ employeeId: "verwaltung", row: "ARZT" }),
      shift({ employeeId: "arzt", row: "ARZT", date: "2026-11-11", locationKind: "VWT", locationCode: "VWT" }),
    ]);
    expect(warnings.map((w) => w.code)).toEqual(["QUALIFIKATION", "QUALIFIKATION", "QUALIFIKATION", "QUALIFIKATION"]);
    expect(warnings[0].message).toBe("RaNus: Qualifikation Anästhesiepflege (A) passt nicht – erwartet F/H");
  });

  it("nimmt Hospitationen von der Qualifikationsprüfung aus und ignoriert unbekannte Mitarbeiter", () => {
    expect(codes([shift({ employeeId: "student", row: "ARZT", tags: ["HOSP"] })])).toEqual([]);
    const warnings = run([shift({ employeeId: "ghost", start: t(7), end: t(19) })]);
    expect(warnings.map((w) => w.code)).toEqual(["MAX_TAGESARBEITSZEIT"]);
    expect(warnings[0].message).toContain("?:");
  });

  it("warnt bei Einteilung an einem als nicht verfügbar gemeldeten Wochentag", () => {
    const monday = shift({ employeeId: "pflege", row: "PFLEGE", date: "2026-11-09" });
    const tuesday = shift({ employeeId: "pflege", row: "PFLEGE", date: "2026-11-10" });
    const warnings = run([monday, tuesday], { unavailabilities: [{ employeeId: "pflege", weekday: 1 }] });
    expect(warnings.map((w) => [w.code, w.shiftId])).toEqual([["NICHT_VERFUEGBAR", monday.id]]);
  });
});

describe("Non-Blocking Override", () => {
  it("liefert Verstöße ausschließlich als Warnungen und wirft nie", () => {
    const shifts = [
      shift({ employeeId: "pflege", row: "ARZT", start: t(5), end: t(20) }),
      shift({ employeeId: "pflege", row: "ARZT", start: t(6), end: t(21), locationCode: "LMC" }),
      shift({ employeeId: "pflege", row: "ARZT", date: "2026-11-10", start: t(4), end: t(8) }),
    ];
    const input: RuleInput = {
      shifts,
      absences: [{ employeeId: "pflege", date: "2026-11-09", type: "K" }],
      employees,
      unavailabilities: [{ employeeId: "pflege", weekday: 1 }],
    };
    expect(() => evaluateRules(input)).not.toThrow();
    const result = new Set(evaluateRules(input).map((w) => w.code));
    expect(result).toEqual(new Set(["MAX_TAGESARBEITSZEIT", "RUHEZEIT", "DOPPELBUCHUNG", "ABWESEND", "QUALIFIKATION", "NICHT_VERFUEGBAR"]));
  });

  it("liefert für einen regelkonformen Plan keine Warnungen", () => {
    expect(run([])).toEqual([]);
  });
});
