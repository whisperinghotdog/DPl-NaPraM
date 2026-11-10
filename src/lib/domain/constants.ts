/** Stammdaten-Konstanten: Qualifikationen, Rollen, Standorte, Dienst-Typen. */

export const QUALIFICATIONS = ["A", "F", "H", "S", "V"] as const;
export type Qualification = (typeof QUALIFICATIONS)[number];

export const QUALIFICATION_LABELS: Record<Qualification, string> = {
  A: "Anästhesiepflege",
  F: "Facharzt",
  H: "Honorararzt",
  S: "Student",
  V: "Verwaltung",
};

export function isQualification(value: string): value is Qualification {
  return (QUALIFICATIONS as readonly string[]).includes(value);
}

export const ROLES = ["ADMIN", "PLANER", "MITARBEITER"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export const PLAN_ROWS = ["ARZT", "PFLEGE"] as const;
export type PlanRow = (typeof PLAN_ROWS)[number];
/** Alle Zeilenarten einer Zelle: META = Operateur + OP-Zeitspanne, ABW = Abwesenheitsspalte. */
export type CellRow = PlanRow | "META" | "ABW";
export const ABSENCE_COLUMN_KEY = "ABW";

export type LocationKind = "OP" | "PRS" | "VWT";

export interface LocationSeed {
  code: string;
  name: string;
  kind: LocationKind;
  groupName: string | null;
}

const IMP_GROUP = "IMP";
const BDE_GROUP = "Buchberger / Desmyttére / Engelschalk";

/** 19 OP-Standorte + PRS + VWT = 21 Standorte. */
export const LOCATION_SEEDS: readonly LocationSeed[] = [
  { code: "OCM", name: "OCM", kind: "OP", groupName: null },
  { code: "LMC", name: "LMC", kind: "OP", groupName: null },
  { code: "IMP1", name: "IMP 1", kind: "OP", groupName: IMP_GROUP },
  { code: "IMP2", name: "IMP 2", kind: "OP", groupName: IMP_GROUP },
  { code: "IMP3", name: "IMP 3", kind: "OP", groupName: IMP_GROUP },
  { code: "IMP4", name: "IMP 4", kind: "OP", groupName: IMP_GROUP },
  { code: "IMP", name: "IMP", kind: "OP", groupName: IMP_GROUP },
  { code: "BBM", name: "BBM", kind: "OP", groupName: null },
  { code: "DES", name: "Desmyttére", kind: "OP", groupName: BDE_GROUP },
  { code: "KLE", name: "KLE", kind: "OP", groupName: null },
  { code: "MUD", name: "MUD", kind: "OP", groupName: null },
  { code: "BUC", name: "Buchberger", kind: "OP", groupName: BDE_GROUP },
  { code: "STE", name: "STE", kind: "OP", groupName: null },
  { code: "ENG", name: "Engelschalk", kind: "OP", groupName: BDE_GROUP },
  { code: "LIS", name: "LIS", kind: "OP", groupName: null },
  { code: "DER", name: "DER", kind: "OP", groupName: null },
  { code: "ART", name: "ART", kind: "OP", groupName: null },
  { code: "AAI", name: "AAI", kind: "OP", groupName: null },
  { code: "SCH", name: "SCH", kind: "OP", groupName: null },
  { code: "PRS", name: "PRS", kind: "PRS", groupName: null },
  { code: "VWT", name: "Verwaltung", kind: "VWT", groupName: null },
];

export interface ShiftTypeSeed {
  locationCode: string;
  qualification: Qualification;
  startMinutes: number;
  endMinutes: number;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Standorte, an denen zusätzlich Honorarärzte (H) und Studenten (S) eigene Dienst-Typen haben. */
export const HS_LOCATION_CODES = ["OCM", "LMC", "IMP1", "IMP2", "IMP3", "IMP4"] as const;

/** Standard-Dienstzeiten je Rolle an OP-Standorten. */
export const OP_DEFAULT_TIMES: Record<Exclude<Qualification, "V">, [number, number]> = {
  A: [h(7), h(15, 30)],
  S: [h(7), h(15, 30)],
  F: [h(7, 30), h(15, 30)],
  H: [h(7, 30), h(15, 30)],
};

function buildShiftTypes(): ShiftTypeSeed[] {
  const result: ShiftTypeSeed[] = [];
  for (const loc of LOCATION_SEEDS) {
    if (loc.kind === "OP") {
      const quals: Exclude<Qualification, "V">[] = (HS_LOCATION_CODES as readonly string[]).includes(loc.code)
        ? ["A", "F", "H", "S"]
        : ["A", "F"];
      for (const q of quals) {
        result.push({ locationCode: loc.code, qualification: q, startMinutes: OP_DEFAULT_TIMES[q][0], endMinutes: OP_DEFAULT_TIMES[q][1] });
      }
    } else if (loc.kind === "PRS") {
      result.push({ locationCode: loc.code, qualification: "A", startMinutes: h(8), endMinutes: h(16) });
      result.push({ locationCode: loc.code, qualification: "F", startMinutes: h(8), endMinutes: h(16) });
    } else {
      result.push({ locationCode: loc.code, qualification: "V", startMinutes: h(8), endMinutes: h(16, 30) });
    }
  }
  return result;
}

/**
 * 53 Dienst-Typen (Standort x Qualifikation):
 * 19 OP x (A, F) = 38, 6 Hauptstandorte x (H, S) = 12, PRS x (A, F) = 2, VWT x V = 1.
 */
export const SHIFT_TYPE_SEEDS: readonly ShiftTypeSeed[] = buildShiftTypes();

/** Welche Qualifikationen dürfen in welcher Matrix-Zeile stehen? */
export const ROW_QUALIFICATIONS: Record<PlanRow, readonly Qualification[]> = {
  ARZT: ["F", "H"],
  PFLEGE: ["A", "S"],
};

/** Fallback für Standard-Zeiten, wenn kein eigener Dienst-Typ existiert (H wie F, S wie A). */
export const QUALIFICATION_FALLBACK: Partial<Record<Qualification, Qualification>> = { H: "F", S: "A" };

export function rowForQualification(q: Qualification): PlanRow {
  return q === "F" || q === "H" ? "ARZT" : "PFLEGE";
}
