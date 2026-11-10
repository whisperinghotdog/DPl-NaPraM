/** Reine Logik der Planungsmatrix: Tastatur-Navigation, Spalten-Gruppierung, Verschieben von Einträgen. */
import { splitEntries, type KnownEmployee } from "./parser";

export interface GridPos {
  row: number;
  col: number;
}

export interface KeyLike {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/**
 * Excel-artige Navigation. Liefert die neue Position oder null, wenn die Taste keine Navigationstaste ist.
 * Tab läuft am Zeilenende in die nächste Zeile, Enter bewegt sich nach unten (mit Shift jeweils rückwärts).
 */
export function moveSelection(pos: GridPos, event: KeyLike, rowCount: number, colCount: number): GridPos | null {
  const maxRow = rowCount - 1;
  const maxCol = colCount - 1;
  switch (event.key) {
    case "ArrowUp":
      return { row: clamp(pos.row - 1, maxRow), col: pos.col };
    case "ArrowDown":
      return { row: clamp(pos.row + 1, maxRow), col: pos.col };
    case "ArrowLeft":
      return { row: pos.row, col: clamp(pos.col - 1, maxCol) };
    case "ArrowRight":
      return { row: pos.row, col: clamp(pos.col + 1, maxCol) };
    case "Home":
      return { row: pos.row, col: 0 };
    case "End":
      return { row: pos.row, col: maxCol };
    case "Enter":
      return { row: clamp(pos.row + (event.shiftKey ? -1 : 1), maxRow), col: pos.col };
    case "Tab": {
      const index = pos.row * colCount + pos.col + (event.shiftKey ? -1 : 1);
      const bounded = clamp(index, rowCount * colCount - 1);
      return { row: Math.floor(bounded / colCount), col: bounded % colCount };
    }
    default:
      return null;
  }
}

/** Beginnt ein Tastendruck die direkte Texteingabe in die Zelle? */
export function isTypingKey(event: KeyLike): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export interface ColumnMember {
  id: string;
  code: string;
  name: string;
}

export interface GridColumn {
  key: string;
  label: string;
  members: ColumnMember[];
}

export interface GroupableLocation extends ColumnMember {
  groupName: string | null;
}

/** Einzelstandorte oder – gruppiert – kompakte Sammelspalten (Standorte mit gleichem Gruppennamen). */
export function buildColumns(locations: readonly GroupableLocation[], grouped: boolean): GridColumn[] {
  const columns: GridColumn[] = [];
  const byGroup = new Map<string, GridColumn>();
  for (const loc of locations) {
    const member = { id: loc.id, code: loc.code, name: loc.name };
    if (!grouped || loc.groupName === null) {
      columns.push({ key: loc.id, label: loc.code, members: [member] });
      continue;
    }
    const existing = byGroup.get(loc.groupName);
    if (existing) {
      existing.members.push(member);
    } else {
      const column = { key: `group:${loc.groupName}`, label: loc.groupName, members: [member] };
      byGroup.set(loc.groupName, column);
      columns.push(column);
    }
  }
  return columns;
}

/** Fasst die Zellentexte einer Sammelspalte zusammen: "BUC: JaGei | ENG: RaNus". */
export function composeGroupText(memberCodes: readonly string[], texts: readonly string[]): string {
  if (memberCodes.length === 1) return texts[0] ?? "";
  return memberCodes
    .map((code, i) => ({ code, text: (texts[i] ?? "").trim() }))
    .filter((m) => m.text !== "")
    .map((m) => `${m.code}: ${m.text}`)
    .join(" | ");
}

/**
 * Zerlegt den Text einer Sammelspalte wieder in die Texte der Einzelstandorte.
 * Segmente ohne Präfix gehören zum zuletzt genannten (anfangs: ersten) Standort.
 */
export function splitGroupText(text: string, memberCodes: readonly string[]): string[] {
  if (memberCodes.length === 1) return [text.trim()];
  const parts: string[][] = memberCodes.map(() => []);
  let current = 0;
  for (const rawSegment of text.split(/[|\n]/)) {
    let segment = rawSegment.trim();
    const prefix = /^([A-Za-z0-9]+)\s*:\s*/.exec(segment);
    if (prefix) {
      const index = memberCodes.findIndex((code) => code.toLowerCase() === prefix[1].toLowerCase());
      if (index >= 0) {
        current = index;
        segment = segment.slice(prefix[0].length).trim();
      }
    }
    if (segment !== "") parts[current].push(segment);
  }
  return parts.map((p) => p.join(", "));
}

/** Entfernt den Eintrag mit dem Index aus einem Zellentext. */
export function removeEntry(text: string, index: number, employees: readonly KnownEmployee[] = []): string {
  return splitEntries(text, employees)
    .filter((_, i) => i !== index)
    .join(", ");
}

export function appendEntry(text: string, entry: string): string {
  const base = text.trim();
  const addition = entry.trim();
  if (addition === "") return base;
  return base === "" ? addition : `${base}, ${addition}`;
}

/** Drag-and-Drop einer Schicht: Eintrag aus der Quellzelle in die Zielzelle verschieben (oder kopieren). */
export function moveEntry(
  sourceText: string,
  index: number,
  targetText: string,
  employees: readonly KnownEmployee[] = [],
  copy = false,
): { source: string; target: string } {
  const entry = splitEntries(sourceText, employees)[index];
  if (entry === undefined) return { source: sourceText, target: targetText };
  return {
    source: copy ? sourceText : removeEntry(sourceText, index, employees),
    target: appendEntry(targetText, entry),
  };
}
