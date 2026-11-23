import "server-only";
import { db } from "./db";
import { toIsoDay } from "./plan/params";
import { loadPublishedSlots, slotMinutes, type WeekSource } from "./published-plan";
import { ROLE_LABELS } from "./permissions";
import { addDays, berlinToday, formatDateTime, mondayOf } from "./time";
import { loadTimeDays, type DayData } from "./time-tracking";

export type ReportPeriod = "woche" | "monat";
export const PERIOD_LABELS: Record<ReportPeriod, string> = { woche: "Aktuelle Woche", monat: "Aktueller Monat" };

export const NO_THRESHOLD = "Grenzwert ungeklärt – keine Bewertung/Kappung";

export type ReportRow = {
  userId: string;
  name: string;
  role: string;
  location: string;
  plannedMin: number;
  plannedShifts: number;
  plannedVersions: string[];
  rawMin: number;
  rawStamps: number;
  stampDays: number;
  effectiveMin: number;
  appliedCorrections: number;
  pendingCorrections: number;
  incompleteDays: number;
  runningToday: boolean;
  lineage: { planned: string; raw: string; effective: string; summary: string };
  assessment: string;
};

export type Threshold = { key: string; label: string; status: string; resolved: boolean };

export type Report = {
  period: ReportPeriod;
  periodLabel: string;
  fromIso: string;
  toIso: string;
  countedUntilIso: string | null;
  standText: string;
  location: { id: string; name: string } | null;
  locations: { id: string; name: string }[];
  rows: ReportRow[];
  total: ReportRow;
  coverage: { total: number; assigned: number; open: number; rate: number | null; lineage: string };
  weeks: WeekSource[];
  thresholds: Threshold[];
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function periodRange(period: ReportPeriod, now: Date): { from: Date; to: Date } {
  const today = berlinToday(now);
  if (period === "woche") {
    const from = mondayOf(today);
    return { from, to: addDays(from, 6) };
  }
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const to = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
  return { from, to };
}

function buildLineage(r: Omit<ReportRow, "lineage" | "assessment">, stand: string, weeksMissing: string[]) {
  const planned = r.plannedShifts
    ? `Quelle: ${plural(r.plannedShifts, "Dienst", "Dienste")} aus veröffentlichter Version ${r.plannedVersions.join(", ")}`
    : "Quelle: keine veröffentlichten Dienste im Zeitraum";
  const plannedNote = weeksMissing.length ? ` · Nicht eingerechnet: ${weeksMissing.join(", ")} (keine veröffentlichte Version)` : "";
  const raw = `Quelle: ${plural(r.rawStamps, "Rohstempel", "Rohstempel")} an ${plural(r.stampDays, "Tag", "Tagen")}`;
  const effective = `Quelle: ${plural(r.rawStamps, "Rohstempel", "Rohstempel")} + ${plural(r.appliedCorrections, "genehmigte Korrektur", "genehmigte Korrekturen")}`;
  const notIncluded = `Nicht eingerechnet: ${plural(r.pendingCorrections, "offener Korrekturantrag", "offene Korrekturanträge")}, ${plural(
    r.incompleteDays,
    "unvollständiger Tag",
    "unvollständige Tage",
  )}${r.incompleteDays ? " (offenes Intervall nicht geschätzt)" : ""}`;
  const running = r.runningToday ? " · laufender Dienst heute bis Stand gezählt" : "";
  return {
    planned: planned + plannedNote,
    raw,
    effective,
    summary: `${effective} (Stand: ${stand}) · ${notIncluded}${running}`,
  };
}

export async function buildReport(opts: { period: ReportPeriod; locationId: string | null; now: Date }): Promise<Report> {
  const { period, now } = opts;
  const { from, to } = periodRange(period, now);
  const today = berlinToday(now);
  const countedTo = to < today ? to : today;
  const stand = formatDateTime(now);

  const [locations, rules] = await Promise.all([
    db.location.findMany({ where: { isActive: true }, orderBy: { name: "desc" }, select: { id: true, name: true } }),
    db.ruleConfig.findMany({ where: { key: { in: ["MAX_WORK_HOURS"] } }, select: { key: true, thresholdValue: true, thresholdUnit: true } }),
  ]);
  const location = opts.locationId ? (locations.find((l) => l.id === opts.locationId) ?? null) : null;

  const users = await db.user.findMany({
    where: { isActive: true, ...(location ? { primaryLocationId: location.id } : {}) },
    orderBy: [{ professionGroup: "desc" }, { name: "asc" }],
    select: { id: true, name: true, role: true, primaryLocation: { select: { name: true } } },
  });
  const userIds = users.map((u) => u.id);

  const [{ slots, weeks }, timeDays] = await Promise.all([
    loadPublishedSlots(from, to),
    from <= countedTo ? loadTimeDays(db, { userIds, fromDay: from, toDay: countedTo, now }) : Promise.resolve(new Map<string, Map<string, DayData>>()),
  ]);
  const weeksMissing = weeks.filter((w) => !w.label).map((w) => `Woche ab ${w.weekStartIso.split("-").reverse().join(".")}`);

  const rows: ReportRow[] = users.map((u) => {
    const mine = slots.filter((s) => s.assignee?.id === u.id);
    const base = {
      userId: u.id,
      name: u.name,
      role: ROLE_LABELS[u.role],
      location: u.primaryLocation?.name ?? "–",
      plannedMin: mine.reduce((n, s) => n + slotMinutes(s), 0),
      plannedShifts: mine.length,
      plannedVersions: [...new Set(mine.map((s) => s.versionLabel))],
      rawMin: 0,
      rawStamps: 0,
      stampDays: 0,
      effectiveMin: 0,
      appliedCorrections: 0,
      pendingCorrections: 0,
      incompleteDays: 0,
      runningToday: false,
    };
    for (const d of timeDays.get(u.id)?.values() ?? []) {
      base.rawMin += d.rawSummary.workMin;
      base.effectiveMin += d.effectiveSummary.workMin;
      base.rawStamps += d.raw.length;
      if (d.raw.length) base.stampDays++;
      base.appliedCorrections += d.effectiveEvents.filter((e) => e.origin !== "RAW").length;
      base.pendingCorrections += d.raw.filter((r) => r.hasPending).length + d.extras.filter((x) => x.status === "PENDING").length;
      if (d.effectiveSummary.incomplete) base.incompleteDays++;
      if (d.effectiveSummary.running) base.runningToday = true;
    }
    return { ...base, lineage: buildLineage(base, stand, weeksMissing), assessment: NO_THRESHOLD };
  });

  const sum = (k: keyof ReportRow) => rows.reduce((n, r) => n + (r[k] as number), 0);
  const totalBase = {
    userId: "TOTAL",
    name: `Gesamt (${plural(rows.length, "Person", "Personen")})`,
    role: "",
    location: location?.name ?? "alle Standorte",
    plannedMin: sum("plannedMin"),
    plannedShifts: sum("plannedShifts"),
    plannedVersions: [...new Set(rows.flatMap((r) => r.plannedVersions))],
    rawMin: sum("rawMin"),
    rawStamps: sum("rawStamps"),
    stampDays: sum("stampDays"),
    effectiveMin: sum("effectiveMin"),
    appliedCorrections: sum("appliedCorrections"),
    pendingCorrections: sum("pendingCorrections"),
    incompleteDays: sum("incompleteDays"),
    runningToday: rows.some((r) => r.runningToday),
  };
  const total: ReportRow = { ...totalBase, lineage: buildLineage(totalBase, stand, weeksMissing), assessment: NO_THRESHOLD };

  // Besetzung: Bedarfe nach Saal-Standort
  const covSlots = location ? slots.filter((s) => s.locationId === location.id) : slots;
  const assigned = covSlots.filter((s) => s.assignee).length;
  const labels = [...new Set(weeks.filter((w) => w.label).map((w) => w.label!))];
  const coverage = {
    total: covSlots.length,
    assigned,
    open: covSlots.length - assigned,
    rate: covSlots.length ? Math.round((assigned / covSlots.length) * 1000) / 10 : null,
    lineage: `Quelle: ${plural(covSlots.length, "Bedarf", "Bedarfe")} aus veröffentlichter Version ${labels.join(", ") || "–"}${
      location ? ` (Säle am ${location.name})` : ""
    } (Stand: ${stand}) · Entwürfe nicht berücksichtigt${weeksMissing.length ? ` · Nicht eingerechnet: ${weeksMissing.join(", ")}` : ""}`,
  };

  const maxWork = rules.find((r) => r.key === "MAX_WORK_HOURS");
  const thresholds: Threshold[] = [
    { key: "SOLL", label: "Soll-Wochenstunden", status: NO_THRESHOLD, resolved: false },
    { key: "OVERTIME", label: "Überstundengrenze", status: NO_THRESHOLD, resolved: false },
    { key: "BREAK", label: "Pausenabzug", status: NO_THRESHOLD, resolved: false },
    {
      key: "MAX_WORK",
      label: "Höchstarbeitszeit",
      status:
        maxWork?.thresholdValue != null
          ? `Hinterlegt: ${maxWork.thresholdValue} ${maxWork.thresholdUnit ?? ""} – in dieser Auswertung nicht angewendet`
          : NO_THRESHOLD,
      resolved: maxWork?.thresholdValue != null,
    },
    { key: "ROUNDING", label: "Rundung von Stempelzeiten", status: NO_THRESHOLD, resolved: false },
  ];

  return {
    period,
    periodLabel: PERIOD_LABELS[period],
    fromIso: toIsoDay(from),
    toIso: toIsoDay(to),
    countedUntilIso: from <= countedTo ? toIsoDay(countedTo) : null,
    standText: stand,
    location,
    locations,
    rows,
    total,
    coverage,
    weeks,
    thresholds,
  };
}

const hours = (m: number) => (m / 60).toFixed(2).replace(".", ",");
const csvCell = (v: string | number) => {
  const s = String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV (Semikolon, UTF-8 mit BOM, Dezimalkomma) inkl. Herkunftsspalte */
export function reportCsv(r: Report): string {
  const head = [
    "Person",
    "Rolle",
    "Stammstandort",
    "Geplante Stunden (veröffentlicht)",
    "Gestempelte Roh-Stunden",
    "Effektive Stunden (nach genehmigten Korrekturen)",
    "Rohstempel",
    "Genehmigte Korrekturen",
    "Offene Korrekturanträge",
    "Unvollständige Tage",
    "Bewertung",
    "Herkunft Plan",
    "Herkunft Ist",
  ];
  const line = (x: ReportRow) =>
    [
      x.name,
      x.role,
      x.location,
      hours(x.plannedMin),
      hours(x.rawMin),
      hours(x.effectiveMin),
      x.rawStamps,
      x.appliedCorrections,
      x.pendingCorrections,
      x.incompleteDays,
      x.assessment,
      x.lineage.planned,
      x.lineage.summary,
    ]
      .map(csvCell)
      .join(";");
  const meta = [
    `Auswertung;${r.periodLabel} ${r.fromIso} bis ${r.toIso};Standort: ${r.location?.name ?? "alle"};Stand: ${r.standText}`,
    `Besetzung;${r.coverage.assigned} von ${r.coverage.total} Bedarfen besetzt;${r.coverage.open} offene Lücken;Quote ${r.coverage.rate == null ? "–" : `${String(r.coverage.rate).replace(".", ",")} %`};${csvCell(r.coverage.lineage)}`,
    ...r.thresholds.map((t) => `Grenzwert;${t.label};${csvCell(t.status)}`),
  ];
  return "﻿" + [...meta, "", head.join(";"), ...r.rows.map(line), line(r.total)].join("\r\n") + "\r\n";
}
