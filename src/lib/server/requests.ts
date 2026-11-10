import { rowForQualification, type LocationKind, type PlanRow, type Qualification } from "../domain/constants";
import { absenceCreditMinutes } from "../domain/hours";
import { allowedQualifications } from "../domain/rules";
import { datesBetween, formatDate, formatTime, isIsoDate, isWorkday } from "../domain/time";
import { requireEmployeeId, requirePermission, ValidationError, type Ctx } from "./context";
import { notifyEmployees, notifyPlanners } from "./notifications";
import { saveCells } from "./plan";

export const REQUEST_TYPES = ["URLAUB", "FZA", "WUNSCH", "TAUSCH"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];
export type RequestStatus = "WARTET_KOLLEGE" | "OFFEN" | "GENEHMIGT" | "ABGELEHNT";

export const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  URLAUB: "Urlaub",
  FZA: "Freizeitausgleich",
  WUNSCH: "Wunschdienst",
  TAUSCH: "Schichttausch",
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  WARTET_KOLLEGE: "wartet auf Kollegen",
  OFFEN: "offen",
  GENEHMIGT: "genehmigt",
  ABGELEHNT: "abgelehnt",
};

export interface RequestView {
  id: string;
  type: RequestType;
  status: RequestStatus;
  employeeId: string;
  kuerzel: string;
  employeeName: string;
  dateFrom: string;
  dateTo: string;
  locationCode: string | null;
  swapWithId: string | null;
  swapWithKuerzel: string | null;
  note: string;
  decisionNote: string;
  createdAt: string;
}

const include = {
  employee: { select: { kuerzel: true, name: true } },
  swapWith: { select: { kuerzel: true } },
  location: { select: { code: true } },
} as const;

type RequestRow = {
  id: string;
  type: string;
  status: string;
  employeeId: string;
  dateFrom: string;
  dateTo: string;
  swapWithId: string | null;
  note: string;
  decisionNote: string;
  createdAt: Date;
  employee: { kuerzel: string; name: string };
  swapWith: { kuerzel: string } | null;
  location: { code: string } | null;
};

function toView(r: RequestRow): RequestView {
  return {
    id: r.id,
    type: r.type as RequestType,
    status: r.status as RequestStatus,
    employeeId: r.employeeId,
    kuerzel: r.employee.kuerzel,
    employeeName: r.employee.name,
    dateFrom: r.dateFrom,
    dateTo: r.dateTo,
    locationCode: r.location?.code ?? null,
    swapWithId: r.swapWithId,
    swapWithKuerzel: r.swapWith?.kuerzel ?? null,
    note: r.note,
    decisionNote: r.decisionNote,
    createdAt: r.createdAt.toISOString(),
  };
}

function describe(view: Pick<RequestView, "type" | "dateFrom" | "dateTo">): string {
  const range = view.dateFrom === view.dateTo ? formatDate(view.dateFrom) : `${formatDate(view.dateFrom)}–${formatDate(view.dateTo)}`;
  return `${REQUEST_TYPE_LABELS[view.type]} ${range}`;
}

function assertRange(dateFrom: string, dateTo: string): void {
  if (!isIsoDate(dateFrom) || !isIsoDate(dateTo)) throw new ValidationError("Ungültiges Datum");
  if (dateTo < dateFrom) throw new ValidationError("Das Enddatum liegt vor dem Startdatum");
  if (datesBetween(dateFrom, dateTo).length > 62) throw new ValidationError("Zeitraum zu lang (maximal 62 Tage)");
}

/** Urlaubs- oder FZA-Antrag. */
export async function createAbsenceRequest(
  ctx: Ctx,
  input: { type: "URLAUB" | "FZA"; dateFrom: string; dateTo: string; note?: string },
): Promise<string> {
  requirePermission(ctx, "self:request");
  const employeeId = requireEmployeeId(ctx);
  if (input.type !== "URLAUB" && input.type !== "FZA") throw new ValidationError("Ungültiger Antragstyp");
  assertRange(input.dateFrom, input.dateTo);
  const created = await ctx.db.request.create({
    data: {
      organizationId: ctx.organizationId,
      employeeId,
      type: input.type,
      status: "OFFEN",
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      note: input.note?.trim() ?? "",
    },
  });
  await notifyPlanners(ctx, "ANTRAG_NEU", "Neuer Antrag", describe({ type: input.type, dateFrom: input.dateFrom, dateTo: input.dateTo }));
  return created.id;
}

/** Wunschdienst für einen Tag, optional an einem bestimmten Standort. */
export async function createWishRequest(ctx: Ctx, input: { date: string; locationId?: string | null; note?: string }): Promise<string> {
  requirePermission(ctx, "self:request");
  const employeeId = requireEmployeeId(ctx);
  assertRange(input.date, input.date);
  if (input.locationId) {
    const location = await ctx.db.location.findFirst({ where: { id: input.locationId } });
    if (!location) throw new ValidationError("Unbekannter Standort");
  }
  const created = await ctx.db.request.create({
    data: {
      organizationId: ctx.organizationId,
      employeeId,
      type: "WUNSCH",
      status: "OFFEN",
      dateFrom: input.date,
      dateTo: input.date,
      locationId: input.locationId || null,
      note: input.note?.trim() ?? "",
    },
  });
  await notifyPlanners(ctx, "ANTRAG_NEU", "Neuer Antrag", describe({ type: "WUNSCH", dateFrom: input.date, dateTo: input.date }));
  return created.id;
}

export interface SwapCandidate {
  id: string;
  kuerzel: string;
  name: string;
}

async function ownShift(ctx: Ctx, employeeId: string, date: string, locationId: string) {
  return ctx.db.assignment.findFirst({
    where: { employeeId, date, locationId, cancelledOn: null },
    include: { location: true },
  });
}

/** Qualifizierte Kollegen für die Übernahme einer eigenen Schicht: passende Qualifikation, am Tag weder eingeteilt noch abwesend. */
export async function listSwapCandidates(ctx: Ctx, date: string, locationId: string): Promise<SwapCandidate[]> {
  requirePermission(ctx, "self:request");
  const employeeId = requireEmployeeId(ctx);
  const shift = await ownShift(ctx, employeeId, date, locationId);
  if (!shift) return [];
  const allowed = allowedQualifications(shift.row as PlanRow, shift.location.kind as LocationKind);
  const [colleagues, busy, absent] = await Promise.all([
    ctx.db.employee.findMany({ where: { active: true, id: { not: employeeId }, qualification: { in: [...allowed] } }, orderBy: { kuerzel: "asc" } }),
    ctx.db.assignment.findMany({ where: { date, cancelledOn: null }, select: { employeeId: true } }),
    ctx.db.absence.findMany({ where: { date }, select: { employeeId: true } }),
  ]);
  const blocked = new Set([...busy, ...absent].map((b) => b.employeeId));
  return colleagues.filter((c) => !blocked.has(c.id)).map((c) => ({ id: c.id, kuerzel: c.kuerzel, name: c.name }));
}

/** Tauschanfrage: eigene Schicht an einen qualifizierten Kollegen abgeben. */
export async function createSwapRequest(
  ctx: Ctx,
  input: { date: string; locationId: string; swapWithId: string; note?: string },
): Promise<string> {
  requirePermission(ctx, "self:request");
  const employeeId = requireEmployeeId(ctx);
  assertRange(input.date, input.date);
  const shift = await ownShift(ctx, employeeId, input.date, input.locationId);
  if (!shift) throw new ValidationError("Du hast an diesem Tag keine Schicht an diesem Standort");
  const candidates = await listSwapCandidates(ctx, input.date, input.locationId);
  if (!candidates.some((c) => c.id === input.swapWithId)) throw new ValidationError("Der Kollege ist für diese Schicht nicht qualifiziert oder nicht verfügbar");
  const created = await ctx.db.request.create({
    data: {
      organizationId: ctx.organizationId,
      employeeId,
      type: "TAUSCH",
      status: "WARTET_KOLLEGE",
      dateFrom: input.date,
      dateTo: input.date,
      locationId: input.locationId,
      swapWithId: input.swapWithId,
      note: input.note?.trim() ?? "",
    },
  });
  const me = await ctx.db.employee.findFirst({ where: { id: employeeId } });
  await notifyEmployees(
    ctx,
    [input.swapWithId],
    "TAUSCH_ANFRAGE",
    "Tauschanfrage",
    `${me?.kuerzel ?? "Ein Kollege"} möchte die Schicht am ${formatDate(input.date)} in ${shift.location.code} (${formatTime(shift.startMinutes)}–${formatTime(shift.endMinutes)}) an dich abgeben.`,
  );
  return created.id;
}

/** Antwort des angefragten Kollegen; bei Zusage geht der Tausch zur Freigabe an den Planer. */
export async function respondToSwap(ctx: Ctx, requestId: string, accept: boolean): Promise<void> {
  requirePermission(ctx, "self:request");
  const employeeId = requireEmployeeId(ctx);
  const request = await ctx.db.request.findFirst({ where: { id: requestId, type: "TAUSCH", status: "WARTET_KOLLEGE", swapWithId: employeeId } });
  if (!request) throw new ValidationError("Tauschanfrage nicht gefunden");
  if (accept) {
    await ctx.db.request.update({ where: { id: request.id }, data: { status: "OFFEN" } });
    await notifyPlanners(ctx, "ANTRAG_NEU", "Neuer Antrag", describe({ type: "TAUSCH", dateFrom: request.dateFrom, dateTo: request.dateTo }));
  } else {
    await ctx.db.request.update({ where: { id: request.id }, data: { status: "ABGELEHNT", decidedAt: new Date(), decisionNote: "Vom Kollegen abgelehnt" } });
    await notifyEmployees(ctx, [request.employeeId], "ANTRAG_BEARBEITET", "Tauschanfrage abgelehnt", `Deine Tauschanfrage für den ${formatDate(request.dateFrom)} wurde vom Kollegen abgelehnt.`);
  }
}

/** Antrags-Inbox des Planers: alle offenen Anträge. */
export async function listOpenRequests(ctx: Ctx): Promise<RequestView[]> {
  requirePermission(ctx, "requests:decide");
  const rows = await ctx.db.request.findMany({ where: { status: "OFFEN" }, include, orderBy: { createdAt: "asc" } });
  return rows.map(toView);
}

/** Eigene Anträge sowie an mich gerichtete Tauschanfragen. */
export async function listMyRequests(ctx: Ctx): Promise<{ own: RequestView[]; incomingSwaps: RequestView[] }> {
  requirePermission(ctx, "self:read");
  const employeeId = requireEmployeeId(ctx);
  const [own, incoming] = await Promise.all([
    ctx.db.request.findMany({ where: { employeeId }, include, orderBy: { createdAt: "desc" }, take: 50 }),
    ctx.db.request.findMany({ where: { swapWithId: employeeId, status: "WARTET_KOLLEGE" }, include, orderBy: { createdAt: "asc" } }),
  ]);
  return { own: own.map(toView), incomingSwaps: incoming.map(toView) };
}

function replaceKuerzel(text: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])${escaped}(?![A-Za-zÄÖÜäöüß])`, "i"), `$1${to}`);
}

/** 1-Klick-Entscheidung des Planers inkl. Umsetzung im Plan (Abwesenheit buchen, Wunsch eintragen, Tausch vollziehen). */
export async function decideRequest(ctx: Ctx, requestId: string, approve: boolean, decisionNote = ""): Promise<void> {
  requirePermission(ctx, "requests:decide");
  const request = await ctx.db.request.findFirst({ where: { id: requestId, status: "OFFEN" }, include: { ...include, employee: true } });
  if (!request) throw new ValidationError("Antrag nicht gefunden oder bereits bearbeitet");
  const type = request.type as RequestType;

  if (approve && (type === "URLAUB" || type === "FZA")) {
    const absenceType = type === "URLAUB" ? "U" : "FZA";
    const days = datesBetween(request.dateFrom, request.dateTo).filter(isWorkday);
    if (days.length > 0) {
      await ctx.db.absence.createMany({
        data: days.map((date) => ({
          organizationId: ctx.organizationId,
          employeeId: request.employeeId,
          date,
          type: absenceType,
          creditedMinutes: absenceCreditMinutes(absenceType, date, request.employee.weeklyTargetHours),
          requestId: request.id,
        })),
      });
    }
  }

  if (approve && type === "WUNSCH" && request.locationId) {
    const row = rowForQualification(request.employee.qualification as Qualification);
    const cell = await ctx.db.planCell.findFirst({ where: { date: request.dateFrom, locationKey: request.locationId, row } });
    const already = await ctx.db.assignment.findFirst({ where: { date: request.dateFrom, locationId: request.locationId, employeeId: request.employeeId } });
    if (!already) {
      const text = cell && cell.text.trim() !== "" ? `${cell.text}, ${request.employee.kuerzel}` : request.employee.kuerzel;
      await saveCells(ctx, [{ date: request.dateFrom, locationKey: request.locationId, row, text }]);
    }
  }

  if (approve && type === "TAUSCH") {
    if (!request.locationId || !request.swapWith) throw new ValidationError("Tauschantrag ist unvollständig");
    const shift = await ctx.db.assignment.findFirst({
      where: { employeeId: request.employeeId, date: request.dateFrom, locationId: request.locationId },
      include: { cell: true },
    });
    if (!shift) throw new ValidationError("Die zu tauschende Schicht existiert nicht mehr – bitte Antrag ablehnen");
    const text = replaceKuerzel(shift.cell.text, request.employee.kuerzel, request.swapWith.kuerzel);
    await saveCells(ctx, [{ date: shift.date, locationKey: shift.locationId, row: shift.row as PlanRow, text }]);
  }

  await ctx.db.request.update({
    where: { id: request.id },
    data: { status: approve ? "GENEHMIGT" : "ABGELEHNT", decidedAt: new Date(), decisionNote: decisionNote.trim() },
  });
  const recipients = [request.employeeId, ...(type === "TAUSCH" && request.swapWithId ? [request.swapWithId] : [])];
  await notifyEmployees(
    ctx,
    recipients,
    "ANTRAG_BEARBEITET",
    approve ? "Antrag genehmigt" : "Antrag abgelehnt",
    `${describe({ type, dateFrom: request.dateFrom, dateTo: request.dateTo })} wurde ${approve ? "genehmigt" : "abgelehnt"}.${decisionNote.trim() ? ` Hinweis: ${decisionNote.trim()}` : ""}`,
  );
}

export interface AvailabilityView {
  weekday: number;
  available: boolean;
  note: string;
}

/** Allgemeine Verfügbarkeit je Wochentag (1 = Montag … 7 = Sonntag); ohne Eintrag gilt „verfügbar“. */
export async function getAvailability(ctx: Ctx): Promise<AvailabilityView[]> {
  requirePermission(ctx, "self:read");
  const employeeId = requireEmployeeId(ctx);
  const rows = await ctx.db.availability.findMany({ where: { employeeId } });
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const row = rows.find((r) => r.weekday === weekday);
    return { weekday, available: row ? row.available : weekday <= 5, note: row?.note ?? "" };
  });
}

export async function setAvailability(ctx: Ctx, input: { weekday: number; available: boolean; note?: string }): Promise<void> {
  requirePermission(ctx, "self:request");
  const employeeId = requireEmployeeId(ctx);
  if (!Number.isInteger(input.weekday) || input.weekday < 1 || input.weekday > 7) throw new ValidationError("Ungültiger Wochentag");
  const existing = await ctx.db.availability.findFirst({ where: { employeeId, weekday: input.weekday } });
  const data = { available: input.available, note: input.note?.trim() ?? "" };
  if (existing) await ctx.db.availability.update({ where: { id: existing.id }, data });
  else await ctx.db.availability.create({ data: { organizationId: ctx.organizationId, employeeId, weekday: input.weekday, ...data } });
}
