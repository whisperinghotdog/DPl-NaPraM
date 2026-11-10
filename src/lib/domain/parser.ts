/**
 * Smart-Parser für Planungszellen.
 * Zerlegt Text wie "JaGei-13:00, RaNus bis 12, SaHei-U Einarb." in
 * Mitarbeiter-Kürzel, Zeitmodifikator, Abwesenheitsstatus und Zusatz-Tags.
 */
import { TIME_PATTERN, minutesFromParts } from "./time";

export const ABSENCE_TYPES = ["U", "K", "FZA"] as const;
export type AbsenceType = (typeof ABSENCE_TYPES)[number];

export const ABSENCE_LABELS: Record<AbsenceType, string> = {
  U: "Urlaub",
  K: "Krank",
  FZA: "Freizeitausgleich",
};

export const TAGS = ["EINARB", "HOSP", "HO", "ABGEMELDET"] as const;
export type Tag = (typeof TAGS)[number];

export const TAG_LABELS: Record<Tag, string> = {
  EINARB: "Einarbeitung",
  HOSP: "Hospitation",
  HO: "Home Office",
  ABGEMELDET: "OP abgemeldet",
};

export interface ParsedEntry {
  /** Originaltext des Eintrags */
  raw: string;
  /** Kürzel in kanonischer Schreibweise (falls bekannt), sonst wie eingegeben */
  kuerzel: string | null;
  /** Aufgelöste Mitarbeiter-ID oder null bei unbekanntem Kürzel */
  employeeId: string | null;
  /** Startzeit-Modifikator ("ab 06:15") in Minuten */
  start: number | null;
  /** Endzeit-Modifikator ("-13:00", "bis 12") in Minuten */
  end: number | null;
  absence: AbsenceType | null;
  tags: Tag[];
  /** Datumstext hinter "abgemeldet am" (leer, wenn ohne Datum) */
  cancelledOn: string | null;
  errors: string[];
}

export interface ParsedCell {
  entries: ParsedEntry[];
  /** "abgemeldet am ..." ohne Kürzel gilt für die ganze Zelle */
  cancelledOn: string | null;
  errors: string[];
}

export interface KnownEmployee {
  id: string;
  kuerzel: string;
}

const LETTER = "A-Za-zÄÖÜäöüß";
const KUERZEL_SHAPE = new RegExp(`^[A-ZÄÖÜ][a-zäöüß][A-ZÄÖÜ][a-zäöüß]{2}$`);
const WORD = new RegExp(`[${LETTER}]+`, "g");

const T = TIME_PATTERN;
const RE = {
  space: /^[\s()]+/,
  absence: /^-\s*(FZA|ZA|U|K)(?![A-Za-zÄÖÜäöüß0-9])/i,
  range: new RegExp(`^${T}\\s*(?:-|–|bis)\\s*${T}`, "i"),
  endDash: new RegExp(`^(?:-|–)\\s*${T}`, "i"),
  endBis: new RegExp(`^bis\\s*${T}`, "i"),
  startAb: new RegExp(`^ab\\s*${T}`, "i"),
  einarb: /^-?\s*Einarb(?:eitung|\.)?(?![A-Za-zÄÖÜäöüß])/i,
  hosp: /^-?\s*Hosp(?:itation|\.)?(?![A-Za-zÄÖÜäöüß])/i,
  ho: /^-?\s*HO(?![A-Za-zÄÖÜäöüß])/i,
  cancelled: /^-?\s*abgemeldet(?:\s+am)?(?:\s+(\d{1,2}\.\d{1,2}\.(?:\d{2,4})?))?/i,
  token: /^\S+/,
};

function buildLookup(employees: readonly KnownEmployee[]): Map<string, KnownEmployee> {
  return new Map(employees.map((e) => [e.kuerzel.toLowerCase(), e]));
}

function isKuerzelToken(word: string, lookup: Map<string, KnownEmployee>): boolean {
  return word.length === 5 && (lookup.has(word.toLowerCase()) || KUERZEL_SHAPE.test(word));
}

/** Teilt einen Zellentext an Trennzeichen und an jedem weiteren Kürzel in Einzel-Einträge. */
export function splitEntries(text: string, employees: readonly KnownEmployee[] = []): string[] {
  const lookup = buildLookup(employees);
  const segments: string[] = [];
  for (const part of text.split(/[,;\n+|]/)) {
    let from = 0;
    let seenKuerzel = false;
    for (const match of part.matchAll(WORD)) {
      if (!isKuerzelToken(match[0], lookup)) continue;
      if (seenKuerzel) {
        segments.push(part.slice(from, match.index));
        from = match.index;
      }
      seenKuerzel = true;
    }
    segments.push(part.slice(from));
  }
  return segments.map((s) => s.trim()).filter((s) => s.length > 0);
}

function parseModifiers(rest: string, entry: ParsedEntry): void {
  let s = rest;
  const time = (hh: string, mm: string | undefined, label: string): number | null => {
    const value = minutesFromParts(hh, mm);
    if (value === null) entry.errors.push(`Ungültige Uhrzeit (${label})`);
    return value;
  };
  while (s.length > 0) {
    let m: RegExpExecArray | null;
    if ((m = RE.space.exec(s))) {
      // überspringen
    } else if ((m = RE.absence.exec(s))) {
      const code = m[1].toUpperCase();
      entry.absence = code === "ZA" ? "FZA" : (code as AbsenceType);
    } else if ((m = RE.range.exec(s))) {
      entry.start = time(m[1], m[2], m[0]);
      entry.end = time(m[3], m[4], m[0]);
    } else if ((m = RE.endDash.exec(s)) || (m = RE.endBis.exec(s))) {
      entry.end = time(m[1], m[2], m[0]);
    } else if ((m = RE.startAb.exec(s))) {
      entry.start = time(m[1], m[2], m[0]);
    } else if ((m = RE.einarb.exec(s))) {
      entry.tags.push("EINARB");
    } else if ((m = RE.hosp.exec(s))) {
      entry.tags.push("HOSP");
    } else if ((m = RE.ho.exec(s))) {
      entry.tags.push("HO");
    } else if ((m = RE.cancelled.exec(s))) {
      entry.tags.push("ABGEMELDET");
      entry.cancelledOn = m[1] ?? "";
    } else {
      m = RE.token.exec(s) as RegExpExecArray;
      entry.errors.push(`Nicht erkannt: „${m[0]}“`);
    }
    s = s.slice(m[0].length);
  }
  entry.tags = [...new Set(entry.tags)];
}

/** Parst genau einen Eintrag (ein Kürzel + Modifikatoren). */
export function parseEntry(raw: string, employees: readonly KnownEmployee[] = []): ParsedEntry {
  const lookup = buildLookup(employees);
  const entry: ParsedEntry = {
    raw: raw.trim(),
    kuerzel: null,
    employeeId: null,
    start: null,
    end: null,
    absence: null,
    tags: [],
    cancelledOn: null,
    errors: [],
  };
  let rest = entry.raw;
  const head = new RegExp(`^[${LETTER}]+`).exec(rest);
  if (head && isKuerzelToken(head[0], lookup)) {
    const known = lookup.get(head[0].toLowerCase());
    entry.kuerzel = known ? known.kuerzel : head[0];
    entry.employeeId = known ? known.id : null;
    if (!known) entry.errors.push(`Unbekanntes Kürzel: ${head[0]}`);
    rest = rest.slice(head[0].length);
  }
  parseModifiers(rest, entry);
  if (entry.kuerzel === null && !entry.tags.includes("ABGEMELDET")) {
    entry.errors.unshift("Kein Mitarbeiter-Kürzel erkannt");
  }
  if (entry.absence && (entry.start !== null || entry.end !== null)) {
    entry.errors.push("Abwesenheit und Zeitangabe schließen sich aus");
  }
  if (entry.start !== null && entry.end !== null && entry.end <= entry.start) {
    entry.errors.push("Dienstende liegt nicht nach dem Dienstbeginn");
  }
  return entry;
}

/** Parst den kompletten Text einer Planungszelle. */
export function parseCell(text: string, employees: readonly KnownEmployee[] = []): ParsedCell {
  const cell: ParsedCell = { entries: [], cancelledOn: null, errors: [] };
  for (const segment of splitEntries(text, employees)) {
    const entry = parseEntry(segment, employees);
    if (entry.kuerzel === null && entry.tags.includes("ABGEMELDET")) {
      cell.cancelledOn = entry.cancelledOn;
      cell.errors.push(...entry.errors);
    } else {
      cell.entries.push(entry);
    }
  }
  return cell;
}

export interface ParsedMeta {
  operateur: string;
  opStart: number | null;
  opEnd: number | null;
  cancelledOn: string | null;
  errors: string[];
}

/** Kopfzeile eines Standort-Tages: "Buchberger 08:00-14:00", optional "abgemeldet am 10.11." */
export function parseMeta(text: string): ParsedMeta {
  const meta: ParsedMeta = { operateur: "", opStart: null, opEnd: null, cancelledOn: null, errors: [] };
  let rest = text;
  const cancelled = /abgemeldet(?:\s+am)?(?:\s+(\d{1,2}\.\d{1,2}\.(?:\d{2,4})?))?/i.exec(rest);
  if (cancelled) {
    meta.cancelledOn = cancelled[1] ?? "";
    rest = rest.replace(cancelled[0], " ");
  }
  const range = new RegExp(`${T}\\s*(?:-|–|bis)\\s*${T}`, "i").exec(rest);
  if (range) {
    meta.opStart = minutesFromParts(range[1], range[2]);
    meta.opEnd = minutesFromParts(range[3], range[4]);
    if (meta.opStart === null || meta.opEnd === null || meta.opEnd <= meta.opStart) {
      meta.errors.push("Ungültige OP-Zeitspanne");
      meta.opStart = null;
      meta.opEnd = null;
    }
    rest = rest.replace(range[0], " ");
  }
  meta.operateur = rest.replace(/\s+/g, " ").trim();
  return meta;
}

export interface ShiftDefaults {
  /** Standard-Startzeit des Standorts für die Rolle */
  defaultStart: number;
  /** Standard-Endzeit des Standorts für die Rolle */
  defaultEnd: number;
  /** geplantes OP-Ende des Tages (falls gepflegt) */
  opEnd: number | null;
}

export interface ResolvedTimes {
  start: number;
  end: number;
  errors: string[];
}

/**
 * Wendet die Zeitmodifikatoren an:
 * - Endzeit-Modifikator: Standard-Start bleibt, Ende = angegebene Uhrzeit
 * - Startzeit-Modifikator: Start = angegebene Uhrzeit, Ende = geplantes OP-Ende (sonst Standard-Ende)
 */
export function resolveTimes(entry: Pick<ParsedEntry, "start" | "end">, defaults: ShiftDefaults): ResolvedTimes {
  const start = entry.start ?? defaults.defaultStart;
  const end = entry.end ?? defaults.opEnd ?? defaults.defaultEnd;
  if (end <= start) {
    return { start, end: start, errors: ["Dienstende liegt nicht nach dem Dienstbeginn"] };
  }
  return { start, end, errors: [] };
}

/** Serialisiert einen Eintrag zurück in Zellentext (kanonische Form). */
export function formatEntry(entry: Pick<ParsedEntry, "kuerzel" | "start" | "end" | "absence" | "tags" | "cancelledOn">): string {
  const pad = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  let out = entry.kuerzel ?? "";
  if (entry.absence) out += `-${entry.absence}`;
  if (entry.start !== null) out += ` ab ${pad(entry.start)}`;
  if (entry.end !== null) out += entry.start === null ? `-${pad(entry.end)}` : ` bis ${pad(entry.end)}`;
  for (const tag of entry.tags) {
    if (tag === "EINARB") out += " Einarb.";
    if (tag === "HOSP") out += " Hosp.";
    if (tag === "HO") out += " HO";
    if (tag === "ABGEMELDET") out += ` abgemeldet am ${entry.cancelledOn ?? ""}`.trimEnd();
  }
  return out.trim();
}
