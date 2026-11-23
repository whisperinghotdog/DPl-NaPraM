import "server-only";
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import type { Prisma, ProfessionGroup } from "@prisma/client";
import { HHMM } from "../api";
import { hasPermission, PROFESSION_LABELS, ROLE_LABELS, type RoleKey } from "../permissions";
import { ensureDraft } from "../plan/draft";
import { parseDay, toIsoDay } from "../plan/params";
import { upsertProgram } from "../plan/program";
import { CODE_RE, createLocation, createPerson, createRoom, DEFAULT_GROUP, EMAIL_RE, normCode, normEmail, parseGroup, parseRole, roleNeedsStaffManage, type Actor } from "../setup";
import { addDays, berlinToday, formatTime, mondayOf } from "../time";

type Tx = Prisma.TransactionClient;

// ─────────────────────────── Blätter & Spalten ───────────────────────────

export const SHEETS = { LOC: "Standorte_Saele", PERSON: "Personal", DEMAND: "Bedarfe" } as const;
type SheetName = (typeof SHEETS)[keyof typeof SHEETS];

const COLUMNS: Record<SheetName, { key: string; header: string; width: number; hint: string }[]> = {
  Standorte_Saele: [
    { key: "locCode", header: "Standort-Kürzel", width: 16, hint: "Pflicht, z. B. WEST (A–Z, 0–9, _ -)" },
    { key: "locName", header: "Standort-Name", width: 24, hint: "Pflicht bei neuem Standort" },
    { key: "address", header: "Adresse", width: 26, hint: "optional" },
    { key: "roomCode", header: "Saal-Kürzel", width: 14, hint: "leer = nur Standort anlegen" },
    { key: "roomName", header: "Saal-Name", width: 20, hint: "Pflicht bei Saal-Kürzel" },
  ],
  Personal: [
    { key: "name", header: "Name", width: 24, hint: "Pflicht" },
    { key: "email", header: "E-Mail", width: 28, hint: "Pflicht, eindeutig (Anmeldename)" },
    { key: "role", header: "Rolle", width: 16, hint: "Pflegekraft · Arzt · Disponent · Pflegeleitung · Verwaltung" },
    { key: "group", header: "Berufsgruppe", width: 18, hint: "Pflege · Ärztlicher Dienst · Verwaltung (leer = aus Rolle)" },
    { key: "locCode", header: "Stammstandort-Kürzel", width: 20, hint: "optional, vorhandener oder im Blatt Standorte_Saele neuer Standort" },
    { key: "quals", header: "Qualifikationen", width: 30, hint: "Kürzel, kommagetrennt (siehe Blatt Hinweise)" },
  ],
  Bedarfe: [
    { key: "date", header: "Datum", width: 12, hint: "TT.MM.JJJJ oder JJJJ-MM-TT, nicht in der Vergangenheit" },
    { key: "roomCode", header: "Saal-Kürzel", width: 12, hint: "vorhandener oder neuer Saal" },
    { key: "opStart", header: "OP-Beginn", width: 11, hint: "HH:MM" },
    { key: "opEnd", header: "OP-Ende", width: 10, hint: "HH:MM" },
    { key: "group", header: "Berufsgruppe", width: 18, hint: "Pflege · Ärztlicher Dienst" },
    { key: "qual", header: "Qualifikation-Kürzel", width: 20, hint: "optional" },
    { key: "shiftStart", header: "Dienstbeginn", width: 12, hint: "HH:MM" },
    { key: "shiftEnd", header: "Dienstende", width: 12, hint: "HH:MM" },
    { key: "label", header: "Bezeichnung", width: 22, hint: "optional" },
  ],
};

type RefData = {
  quals: { id: string; code: string; name: string; professionGroup: ProfessionGroup | null }[];
  locations: { id: string; code: string; name: string }[];
  rooms: { id: string; code: string; name: string; locationId: string; isActive: boolean }[];
};

async function loadRefs(c: Tx): Promise<RefData> {
  const [quals, locations, rooms] = await Promise.all([
    c.qualification.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true, professionGroup: true } }),
    c.location.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    c.operatingRoom.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, locationId: true, isActive: true } }),
  ]);
  return { quals, locations, rooms };
}

// ─────────────────────────── Vorlagen erzeugen ───────────────────────────

const deDate = (d: Date) => toIsoDay(d).split("-").reverse().join(".");

/** Leere Vorlage bzw. Beispiel-Datei mit Testfällen (1 Duplikat, 1 Fehler, 1 vorhandener Datensatz) */
export async function buildWorkbook(kind: "leer" | "beispiel", c: Tx, now: Date): Promise<Buffer> {
  const refs = await loadRefs(c);
  const wb = new ExcelJS.Workbook();
  wb.creator = "NaPraM Dienstplan";
  wb.created = now;

  for (const name of Object.values(SHEETS)) {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = COLUMNS[name].map((col) => ({ header: col.header, key: col.key, width: col.width, style: { numFmt: "@" } }));
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6470" } };
    COLUMNS[name].forEach((col, i) => (head.getCell(i + 1).note = col.hint));
  }
  const roleList = `"${Object.values(ROLE_LABELS).map((l) => l.replace(" / Ärztin", "")).join(",")}"`;
  const pers = wb.getWorksheet(SHEETS.PERSON)!;
  const dem = wb.getWorksheet(SHEETS.DEMAND)!;

  if (kind === "beispiel") {
    const tue = addDays(mondayOf(berlinToday(now)), 8); // Dienstag nächster Woche
    wb.getWorksheet(SHEETS.LOC)!.addRows([
      { locCode: "WEST", locName: "Standort West", address: "Demo-Adresse West", roomCode: "OP5", roomName: "OP 5 (West)" },
      { locCode: "ZENTRUM", locName: "Standort Zentrum", address: "", roomCode: "OP1", roomName: "OP 1" },
    ]);
    pers.addRows([
      { name: "Nina Vogel", email: "n.vogel@napram.local", role: "Pflegekraft", group: "Pflege", locCode: "WEST", quals: "ANAESTH_PFLEGE" },
      { name: "Dr. Jonas Berger", email: "j.berger@napram.local", role: "Arzt", group: "Ärztlicher Dienst", locCode: "WEST", quals: "FA_ANAESTH, REGIONAL" },
      { name: "Nina Vogel", email: "n.vogel@napram.local", role: "Pflegekraft", group: "Pflege", locCode: "WEST", quals: "ANAESTH_PFLEGE" },
      { name: "Lena Hofmann", email: "l.hofmann@napram.local", role: "Pflegekraft", group: "Pflege", locCode: "ZENTRUM", quals: "ANAESTH_PFLEGE" },
    ]);
    dem.addRows([
      { date: deDate(tue), roomCode: "OP5", opStart: "07:30", opEnd: "15:30", group: "Pflege", qual: "ANAESTH_PFLEGE", shiftStart: "07:00", shiftEnd: "15:45", label: "Anästhesiepflege" },
      { date: deDate(tue), roomCode: "OP5", opStart: "07:30", opEnd: "15:30", group: "Ärztlicher Dienst", qual: "FA_ANAESTH", shiftStart: "07:15", shiftEnd: "15:45", label: "" },
      { date: deDate(tue), roomCode: "OP5", opStart: "07:30", opEnd: "15:30", group: "Pflege", qual: "OP_PFLEGE", shiftStart: "07:00", shiftEnd: "25:00", label: "OP-Pflege (Testfall Fehler)" },
    ]);
  }

  // Auswahllisten erst nach den Beispielzeilen setzen (sonst gelten die Zeilen als belegt und addRows hängt hinten an)
  for (let r = 2; r <= 200; r++) {
    pers.getCell(`C${r}`).dataValidation = { type: "list", allowBlank: true, formulae: [roleList] };
    pers.getCell(`D${r}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"Pflege,Ärztlicher Dienst,Verwaltung"'] };
    dem.getCell(`E${r}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"Pflege,Ärztlicher Dienst"'] };
  }

  const info = wb.addWorksheet("Hinweise");
  info.columns = [{ width: 28 }, { width: 70 }];
  const add = (a: string, b = "", bold = false) => {
    const row = info.addRow([a, b]);
    if (bold) row.font = { bold: true };
  };
  add("NaPraM – Import-Vorlage", kind === "beispiel" ? "Beispiel mit Testfällen: 1 vorhandener Saal, 1 Duplikat (Warnung), 1 vorhandene Person, 1 ungültige Uhrzeit (Fehler)" : "Leere Vorlage", true);
  add("Ablauf", "Datei hochladen → Prüfbericht (es wird nichts gespeichert) → „Gültige Zeilen jetzt übernehmen“.");
  add("Regeln", "Es werden nur NEUE Datensätze angelegt. Vorhandene werden übersprungen, nie geändert oder gelöscht.");
  add("Uhrzeiten", "HH:MM (00:00–23:59). Datum TT.MM.JJJJ oder JJJJ-MM-TT.");
  add("");
  add("Qualifikationen (Kürzel)", "Name · Berufsgruppe", true);
  for (const q of refs.quals) add(q.code, `${q.name} · ${q.professionGroup ? PROFESSION_LABELS[q.professionGroup] : "alle"}`);
  add("");
  add("Vorhandene Standorte", "", true);
  for (const l of refs.locations) add(l.code, l.name);
  add("");
  add("Vorhandene Säle", "", true);
  for (const r of refs.rooms) add(r.code, `${r.name} · ${refs.locations.find((l) => l.id === r.locationId)?.name ?? ""}`);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ─────────────────────────── Einlesen ───────────────────────────

type Cell = ExcelJS.CellValue;

function cellText(v: Cell): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("text" in v) return String(v.text).trim();
    if ("result" in v) return v.result == null ? "" : cellText(v.result as Cell);
    if ("error" in v) return "";
  }
  return String(v).trim();
}

/** Uhrzeit aus Text („7:30“, „07.30“) oder Excel-Zeitwert → HH:MM bzw. null */
function parseTime(v: Cell): { ok: true; value: string } | { ok: false; raw: string } {
  if (v instanceof Date) return { ok: true, value: `${String(v.getUTCHours()).padStart(2, "0")}:${String(v.getUTCMinutes()).padStart(2, "0")}` };
  if (typeof v === "number" && v >= 0 && v < 1) {
    const m = Math.round(v * 1440);
    return { ok: true, value: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` };
  }
  const raw = cellText(v);
  const m = raw.match(/^(\d{1,2})[:.](\d{2})(?::00)?$/);
  const value = m ? `${m[1].padStart(2, "0")}:${m[2]}` : raw;
  return HHMM.test(value) ? { ok: true, value } : { ok: false, raw };
}

function parseDate(v: Cell): string | null {
  if (v instanceof Date) return toIsoDay(new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate())));
  const raw = cellText(v);
  let y: number, mo: number, d: number;
  let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? toIsoDay(dt) : null;
}

type RawRow = { row: number; cells: Record<string, Cell> };
export type ParsedFile = { sheets: Record<SheetName, RawRow[] | null>; sha256: string };

const MAX_ROWS = 500;

export async function parseWorkbook(buf: Buffer): Promise<ParsedFile> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
  const sheets = {} as Record<SheetName, RawRow[] | null>;
  const norm = (s: string) => s.toLowerCase().replace(/ä/g, "ae").replace(/[^a-z0-9]/g, "");
  for (const name of Object.values(SHEETS)) {
    const ws = wb.worksheets.find((w) => norm(w.name) === norm(name));
    if (!ws) {
      sheets[name] = null;
      continue;
    }
    // Spalten über die Kopfzeile zuordnen (Reihenfolge egal)
    const header = ws.getRow(1);
    const map = new Map<number, string>();
    header.eachCell((cell, col) => {
      const h = norm(cellText(cell.value));
      const hit = COLUMNS[name].find((c) => h.startsWith(norm(c.header)));
      if (hit) map.set(col, hit.key);
    });
    const rows: RawRow[] = [];
    ws.eachRow((r, rowNo) => {
      if (rowNo === 1 || rows.length >= MAX_ROWS) return;
      const cells: Record<string, Cell> = {};
      let any = false;
      for (const [col, key] of map) {
        const v = r.getCell(col).value;
        cells[key] = v;
        if (cellText(v) !== "") any = true;
      }
      if (any) rows.push({ row: rowNo, cells });
    });
    sheets[name] = rows;
  }
  return { sheets, sha256: createHash("sha256").update(buf).digest("hex") };
}

// ─────────────────────────── Prüfen (Dry-Run) ───────────────────────────

export type RowStatus = "NEU" | "VORHANDEN" | "WARNUNG" | "FEHLER";
export type ReportRow = { row: number; status: RowStatus; willImport: boolean; label: string; messages: string[] };
export type SheetReport = { name: SheetName; title: string; found: boolean; rows: ReportRow[] };
export type ImportReport = {
  summary: { neu: number; vorhanden: number; warnungen: number; fehler: number; willImport: number };
  sheets: SheetReport[];
  sha256: string;
};

type PlanLoc = { code: string; name: string; address: string | null };
type PlanRoom = { code: string; name: string; locCode: string };
type PlanPerson = { name: string; email: string; role: RoleKey; group: ProfessionGroup; locCode: string | null; qualIds: string[] };
type PlanDemand = { day: string; roomCode: string; opStart: string; opEnd: string; group: ProfessionGroup; qualId: string | null; qualName: string | null; shiftStart: string; shiftEnd: string; label: string | null };
type Plan = { locations: PlanLoc[]; rooms: PlanRoom[]; people: PlanPerson[]; demands: PlanDemand[] };

const SHEET_TITLES: Record<SheetName, string> = { Standorte_Saele: "Standorte & Säle", Personal: "Personal", Bedarfe: "Bedarfe" };

function finish(r: { row: number; label: string; errors: string[]; warnings: string[]; existing: string | null; skipWarning: boolean }): ReportRow {
  const z = `Zeile ${r.row}: `;
  if (r.errors.length) return { row: r.row, label: r.label, status: "FEHLER", willImport: false, messages: r.errors.map((e) => `${z}${e} – Zeile wird nicht importiert`) };
  if (r.existing) return { row: r.row, label: r.label, status: "VORHANDEN", willImport: false, messages: [`${z}${r.existing} – wird übersprungen`, ...r.warnings.map((w) => z + w)] };
  if (r.warnings.length) return { row: r.row, label: r.label, status: "WARNUNG", willImport: !r.skipWarning, messages: r.warnings.map((w) => z + w) };
  return { row: r.row, label: r.label, status: "NEU", willImport: true, messages: [`${z}wird neu angelegt`] };
}

export async function validate(c: Tx, file: ParsedFile, actor: Actor, now: Date): Promise<{ report: ImportReport; plan: Plan }> {
  const refs = await loadRefs(c);
  const plan: Plan = { locations: [], rooms: [], people: [], demands: [] };
  const sheets: SheetReport[] = [];
  const t = (k: string, cells: Record<string, Cell>) => cellText(cells[k]);

  // ── Standorte & Säle ──
  const locRows: ReportRow[] = [];
  const seenRooms = new Map<string, number>();
  for (const { row, cells } of file.sheets.Standorte_Saele ?? []) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let existing: string | null = null;
    let skipWarning = false;
    const locCode = normCode(t("locCode", cells));
    const locName = t("locName", cells);
    const roomCode = normCode(t("roomCode", cells));
    const roomName = t("roomName", cells);
    const dbLoc = refs.locations.find((l) => l.code === locCode);
    const planned = plan.locations.find((l) => l.code === locCode);
    if (!CODE_RE.test(locCode)) errors.push(`Ungültiges Standort-Kürzel '${t("locCode", cells)}'`);
    else if (!dbLoc && !planned && locName.length < 2) errors.push("Standort-Name fehlt für neuen Standort");
    if (roomCode) {
      if (!CODE_RE.test(roomCode)) errors.push(`Ungültiges Saal-Kürzel '${t("roomCode", cells)}'`);
      else if (roomName.length < 2) errors.push("Saal-Name fehlt");
    }
    const label = [roomCode ? `${roomName || roomCode} (${roomCode})` : null, dbLoc?.name ?? (locName || locCode)].filter(Boolean).join(" · ");
    if (!errors.length) {
      if (dbLoc && locName && locName !== dbLoc.name) warnings.push(`Standort-Name '${locName}' weicht ab – vorhandener Name '${dbLoc.name}' bleibt`);
      const dbRoom = roomCode ? refs.rooms.find((r) => r.code === roomCode) : undefined;
      if (roomCode && seenRooms.has(roomCode)) {
        warnings.push(`Duplikat von Zeile ${seenRooms.get(roomCode)} (Saal ${roomCode}) – wird übersprungen`);
        skipWarning = true;
      } else if (dbRoom) existing = `Saal ${roomCode} bereits vorhanden`;
      else if (!roomCode && dbLoc) existing = `Standort ${locCode} bereits vorhanden`;
      else if (!roomCode && planned) {
        warnings.push(`Standort ${locCode} ist bereits weiter oben geplant – wird übersprungen`);
        skipWarning = true;
      }
      if (roomCode) seenRooms.set(roomCode, seenRooms.get(roomCode) ?? row);
    }
    const r = finish({ row, label, errors, warnings, existing, skipWarning });
    if (r.willImport) {
      if (!dbLoc && !planned) plan.locations.push({ code: locCode, name: locName, address: t("address", cells) || null });
      if (roomCode) plan.rooms.push({ code: roomCode, name: roomName, locCode });
      if (!roomCode && !dbLoc && !planned) r.messages = [`Zeile ${row}: neuer Standort wird angelegt`];
      else if (roomCode && !dbLoc && !planned) r.messages = [`Zeile ${row}: neuer Standort + neuer Saal werden angelegt`, ...r.messages.filter((m) => !m.endsWith("wird neu angelegt"))];
    }
    locRows.push(r);
  }
  sheets.push({ name: SHEETS.LOC, title: SHEET_TITLES.Standorte_Saele, found: file.sheets.Standorte_Saele !== null, rows: locRows });
  const locKnown = (code: string) => refs.locations.some((l) => l.code === code) || plan.locations.some((l) => l.code === code);
  const roomKnown = (code: string) => refs.rooms.some((r) => r.code === code && r.isActive) || plan.rooms.some((r) => r.code === code);

  // ── Personal ──
  const personRows: ReportRow[] = [];
  const emails = new Set((await c.user.findMany({ select: { email: true } })).map((u) => u.email.toLowerCase()));
  const seenEmails = new Map<string, number>();
  for (const { row, cells } of file.sheets.Personal ?? []) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let existing: string | null = null;
    let skipWarning = false;
    const name = t("name", cells);
    const email = normEmail(t("email", cells));
    const role = parseRole(t("role", cells));
    const groupRaw = t("group", cells);
    const parsedGroup = parseGroup(groupRaw);
    if (name.length < 2) errors.push("Name fehlt");
    if (!EMAIL_RE.test(email)) errors.push(`Ungültige E-Mail '${t("email", cells)}'`);
    if (!role) errors.push(`Unbekannte Rolle '${t("role", cells)}'`);
    if (groupRaw && !parsedGroup) errors.push(`Unbekannte Berufsgruppe '${groupRaw}'`);
    if (role && roleNeedsStaffManage(role) && !hasPermission(actor.permissions, "STAFF_MANAGE")) {
      errors.push(`Rolle '${ROLE_LABELS[role]}' enthält Verwaltungs-/HR-Rechte – nur mit Recht „Rechte & Personal verwalten“`);
    }
    const group = parsedGroup ?? (role ? DEFAULT_GROUP[role] : "PFLEGE");
    const qualIds: string[] = [];
    let locCode: string | null = null;
    if (!errors.length) {
      if (seenEmails.has(email)) {
        warnings.push(`Duplikat von Zeile ${seenEmails.get(email)} (gleiche E-Mail ${email}) – wird übersprungen`);
        skipWarning = true;
      } else if (emails.has(email)) existing = `E-Mail ${email} bereits vorhanden`;
      seenEmails.set(email, seenEmails.get(email) ?? row);
      const lc = normCode(t("locCode", cells));
      if (lc) {
        if (locKnown(lc)) locCode = lc;
        else warnings.push(`Stammstandort '${lc}' unbekannt – Person wird ohne Stammstandort angelegt`);
      }
      for (const code of t("quals", cells).split(/[,;]/).map(normCode).filter(Boolean)) {
        const q = refs.quals.find((x) => x.code === code);
        if (!q) warnings.push(`Qualifikation '${code}' unbekannt – wird ignoriert`);
        else if (q.professionGroup && q.professionGroup !== group) warnings.push(`Qualifikation '${q.name}' passt nicht zur Berufsgruppe – wird ignoriert`);
        else if (!qualIds.includes(q.id)) qualIds.push(q.id);
      }
    }
    const label = `${name || "?"} · ${email || "?"}${role ? ` · ${ROLE_LABELS[role]}` : ""}`;
    const r = finish({ row, label, errors, warnings, existing, skipWarning });
    if (r.willImport) plan.people.push({ name, email, role: role!, group, locCode, qualIds });
    personRows.push(r);
  }
  sheets.push({ name: SHEETS.PERSON, title: SHEET_TITLES.Personal, found: file.sheets.Personal !== null, rows: personRows });

  // ── Bedarfe ──
  const demandRows: ReportRow[] = [];
  const today = toIsoDay(berlinToday(now));
  const canPlan = hasPermission(actor.permissions, "PLAN_EDIT");
  const rawDemands = file.sheets.Bedarfe ?? [];
  // Vorhandene Saalprogramme + Bedarfe der betroffenen Tage
  const days = [...new Set(rawDemands.map((d) => parseDate(d.cells.date)).filter(Boolean) as string[])];
  const schedules = days.length
    ? await c.roomSchedule.findMany({
        where: { date: { in: days.map(parseDay) } },
        select: { date: true, opStart: true, opEnd: true, operatingRoom: { select: { code: true } }, demandSlots: { select: { requiredProfessionGroup: true, requiredQualificationId: true, shiftStart: true, shiftEnd: true } } },
      })
    : [];
  const schedOf = (room: string, day: string) => schedules.find((s) => s.operatingRoom.code === room && toIsoDay(s.date) === day);
  const seenDemand = new Map<string, number>();
  const fileOp = new Map<string, { row: number; op: string }>();
  for (const { row, cells } of rawDemands) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let existing: string | null = null;
    let skipWarning = false;
    if (!canPlan) errors.push("Recht „Plan bearbeiten“ (PLAN_EDIT) fehlt – Bedarfe können nicht angelegt werden");
    const day = parseDate(cells.date);
    if (!day) errors.push(`Ungültiges Datum '${cellText(cells.date)}'`);
    else if (day < today) errors.push(`Datum ${day.split("-").reverse().join(".")} liegt in der Vergangenheit`);
    const roomCode = normCode(t("roomCode", cells));
    if (!roomCode || !roomKnown(roomCode)) errors.push(`Unbekannter Saal '${t("roomCode", cells)}'`);
    const times = { opStart: "Startzeit (OP-Beginn)", opEnd: "Endzeit (OP-Ende)", shiftStart: "Startzeit (Dienstbeginn)", shiftEnd: "Endzeit (Dienstende)" } as const;
    const tv: Partial<Record<keyof typeof times, string>> = {};
    for (const k of Object.keys(times) as (keyof typeof times)[]) {
      const p = parseTime(cells[k]);
      if (p.ok) tv[k] = p.value;
      else errors.push(`Ungültige ${times[k]} '${p.raw}'`);
    }
    if (tv.opStart && tv.opEnd && tv.opEnd <= tv.opStart) errors.push(`OP-Ende ${tv.opEnd} liegt nicht nach OP-Beginn ${tv.opStart}`);
    if (tv.shiftStart && tv.shiftEnd && tv.shiftEnd <= tv.shiftStart) errors.push(`Dienstende ${tv.shiftEnd} liegt nicht nach Dienstbeginn ${tv.shiftStart}`);
    const group = parseGroup(t("group", cells));
    if (group !== "PFLEGE" && group !== "ARZT") errors.push(`Ungültige Berufsgruppe '${t("group", cells)}' (Pflege oder Ärztlicher Dienst)`);
    const qc = normCode(t("qual", cells));
    const q = qc ? refs.quals.find((x) => x.code === qc) : null;
    if (qc && !q) errors.push(`Unbekannte Qualifikation '${qc}'`);
    else if (q?.professionGroup && group && q.professionGroup !== group) errors.push(`Qualifikation '${q.name}' passt nicht zur Berufsgruppe`);

    const label = `${day ? day.split("-").reverse().join(".") : "?"} · ${roomCode || "?"} · ${group ? PROFESSION_LABELS[group] : "?"}${q ? ` (${q.name})` : ""} · ${tv.shiftStart ?? "?"}–${tv.shiftEnd ?? (cellText(cells.shiftEnd) || "?")}`;
    let opStart = tv.opStart!;
    let opEnd = tv.opEnd!;
    if (!errors.length) {
      const key = [day, roomCode, group, q?.id ?? "", tv.shiftStart, tv.shiftEnd].join("|");
      const sched = schedOf(roomCode, day!);
      const dup = sched?.demandSlots.find(
        (s) => s.requiredProfessionGroup === group && (s.requiredQualificationId ?? "") === (q?.id ?? "") && formatTime(s.shiftStart) === tv.shiftStart && formatTime(s.shiftEnd) === tv.shiftEnd,
      );
      if (seenDemand.has(key)) {
        warnings.push(`Duplikat von Zeile ${seenDemand.get(key)} (gleicher Bedarf) – wird übersprungen`);
        skipWarning = true;
      } else if (dup) existing = "Gleicher Bedarf in diesem Saalprogramm bereits vorhanden";
      seenDemand.set(key, seenDemand.get(key) ?? row);
      const opKey = `${roomCode}|${day}`;
      if (sched && (formatTime(sched.opStart) !== opStart || formatTime(sched.opEnd) !== opEnd)) {
        warnings.push(`Saalprogramm existiert bereits mit OP-Zeit ${formatTime(sched.opStart)}–${formatTime(sched.opEnd)} – vorhandene OP-Zeit bleibt`);
        opStart = formatTime(sched.opStart);
        opEnd = formatTime(sched.opEnd);
      } else if (fileOp.has(opKey) && fileOp.get(opKey)!.op !== `${opStart}–${opEnd}`) {
        const first = fileOp.get(opKey)!;
        warnings.push(`Abweichende OP-Zeit – OP-Zeit ${first.op} aus Zeile ${first.row} wird verwendet`);
        [opStart, opEnd] = first.op.split("–");
      }
      if (!fileOp.has(opKey)) fileOp.set(opKey, { row, op: `${opStart}–${opEnd}` });
    }
    const r = finish({ row, label, errors, warnings, existing, skipWarning });
    if (r.willImport) {
      plan.demands.push({ day: day!, roomCode, opStart, opEnd, group: group!, qualId: q?.id ?? null, qualName: q?.name ?? null, shiftStart: tv.shiftStart!, shiftEnd: tv.shiftEnd!, label: t("label", cells) || null });
    }
    demandRows.push(r);
  }
  sheets.push({ name: SHEETS.DEMAND, title: SHEET_TITLES.Bedarfe, found: file.sheets.Bedarfe !== null, rows: demandRows });

  const all = sheets.flatMap((s) => s.rows);
  const count = (s: RowStatus) => all.filter((r) => r.status === s).length;
  return {
    report: {
      summary: { neu: all.filter((r) => r.willImport).length, vorhanden: count("VORHANDEN"), warnungen: count("WARNUNG"), fehler: count("FEHLER"), willImport: all.filter((r) => r.willImport).length },
      sheets,
      sha256: file.sha256,
    },
    plan,
  };
}

// ─────────────────────────── Übernehmen ───────────────────────────

export type CommitResult = {
  created: { locations: number; rooms: number; people: number; demands: number };
  credentials: { name: string; email: string; password: string }[];
};

/** Schreibt ausschließlich die geprüften neuen Datensätze (innerhalb der übergebenen Transaktion) */
export async function applyPlan(tx: Tx, plan: Plan, actor: Actor & { name?: string }): Promise<CommitResult> {
  const SRC = "EXCEL_IMPORT";
  const locId = new Map((await tx.location.findMany({ select: { id: true, code: true } })).map((l) => [l.code, l.id]));
  for (const l of plan.locations) locId.set(l.code, (await createLocation(tx, actor, l, SRC)).id);
  const roomId = new Map((await tx.operatingRoom.findMany({ select: { id: true, code: true, name: true } })).map((r) => [r.code, { id: r.id, name: r.name }]));
  for (const r of plan.rooms) {
    const room = await createRoom(tx, actor, { locationId: locId.get(r.locCode)!, code: r.code, name: r.name }, SRC);
    roomId.set(r.code, { id: room.id, name: room.name });
  }
  const credentials: CommitResult["credentials"] = [];
  for (const p of plan.people) {
    const u = await createPerson(tx, actor, { name: p.name, email: p.email, role: p.role, professionGroup: p.group, primaryLocationId: p.locCode ? (locId.get(p.locCode) ?? null) : null, qualificationIds: p.qualIds }, SRC);
    credentials.push({ name: u.name, email: u.email, password: u.initialPassword });
  }
  // Bedarfe je Saal + Tag gebündelt; Entwurf der Woche sicherstellen
  const groups = new Map<string, PlanDemand[]>();
  for (const d of plan.demands) groups.set(`${d.roomCode}|${d.day}`, [...(groups.get(`${d.roomCode}|${d.day}`) ?? []), d]);
  let demands = 0;
  for (const list of groups.values()) {
    const first = list[0];
    const day = parseDay(first.day);
    const room = roomId.get(first.roomCode)!;
    await ensureDraft(tx, day, actor.id);
    const out = await upsertProgram(tx, {
      actorId: actor.id,
      roomId: room.id,
      roomName: room.name,
      day,
      opStart: first.opStart,
      opEnd: first.opEnd,
      demands: list.map((d) => ({ group: d.group, qualificationId: d.qualId, qualificationName: d.qualName, shiftStart: d.shiftStart, shiftEnd: d.shiftEnd, label: d.label })),
      source: SRC,
    });
    demands += out.slotIds.length;
  }
  return { created: { locations: plan.locations.length, rooms: plan.rooms.length, people: plan.people.length, demands }, credentials };
}
