import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, requirePermission } from "@/lib/api";
import type { AuditItem } from "@/lib/plan/types";

const ACTION_LABELS: Record<string, string> = {
  PLAN_PUBLISHED: "Plan veröffentlicht",
  DRAFT_CREATED: "Entwurf angelegt",
  ASSIGNMENT_CREATED: "Person zugewiesen",
  ASSIGNMENT_REMOVED: "Besetzung entfernt",
  ASSIGNMENT_MOVED: "Umbesetzt",
  ROOM_SCHEDULE_CREATED: "Saal-Programm angelegt",
  ROOM_SCHEDULE_UPDATED: "OP-Zeit geändert",
  DEMAND_SLOT_CREATED: "Bedarf angelegt",
  TEMPLATE_CREATED: "Vorlage gespeichert",
  TEMPLATE_APPLIED: "Vorlage angewendet",
  LOGIN: "Angemeldet",
  LOGOUT: "Abgemeldet",
  DEMO_USER_SWITCH: "Demo-Personenwechsel",
  REQUEST_CREATED: "Antrag gestellt",
  REQUEST_APPROVED: "Antrag genehmigt",
  REQUEST_REJECTED: "Antrag abgelehnt",
  SWAP_EXECUTED: "Diensttausch im Entwurf ausgeführt",
  DIRECTIVE_CREATED: "Dienstanweisung erstellt",
  DIRECTIVE_ACKNOWLEDGED: "Dienstanweisung quittiert",
  NOTE_CREATED: "Hinweis/Rückfrage",
  CLOCK_EVENT: "Gestempelt",
  CORRECTION_REQUESTED: "Zeitkorrektur beantragt",
  CORRECTION_APPROVED: "Zeitkorrektur genehmigt",
  CORRECTION_REJECTED: "Zeitkorrektur abgelehnt",
  PERMISSION_GRANTED: "Recht vergeben",
  PERMISSION_REVOKED: "Recht entzogen",
  PERMISSIONS_RESET: "Rechte auf Rollenvorlage gesetzt",
  PERMISSIONS_MIGRATION: "Rechte-Migration (Seed)",
  HR_UNLOCK_SUCCESS: "HR-Tresor entsperrt",
  HR_UNLOCK_FAILED: "HR-Tresor: Fehlversuch",
  HR_UNLOCK_BLOCKED: "HR-Tresor: gesperrt nach Fehlversuchen",
  HR_LOCKED: "HR-Tresor gesperrt",
  HR_SENSITIVE_VIEWED: "Sensible Personaldaten angezeigt",
  REPORT_EXPORTED: "Auswertung exportiert",
  LOCATION_CREATED: "Standort angelegt",
  ROOM_CREATED: "OP-Saal angelegt",
  USER_CREATED: "Person angelegt",
  IMPORT_CHECKED: "Excel-Import geprüft (Dry-Run)",
  IMPORT_COMMITTED: "Excel-Import übernommen",
};

const KEY_LABELS: Record<string, string> = {
  permissions: "Rechte",
  permission: "Recht",
  person: "Person",
  attempt: "Versuch",
  validMinutes: "Gültig (Min.)",
  employees: "Personen",
  confidentialReasons: "Vertrauliche Gründe",
  rows: "Zeilen",
  fileName: "Datei",
  neu: "Neu",
  uebersprungen: "Übersprungen",
  warnungen: "Warnungen",
  fehler: "Fehler",
  angelegt: "Angelegt",
  status: "Status",
  label: "Version",
  basedOn: "Basis",
  comment: "Kommentar",
  changes: "Änderungen",
  assignments: "Besetzungen",
  openSlots: "Lücken",
  warnings: "Warnungen",
  unresolvedRules: "Ungeklärt",
  slot: "Slot",
  userName: "Person",
  slotStatus: "Slot",
  previousSlotStatus: "Alter Slot",
  room: "Saal",
  date: "Tag",
  opStart: "OP-Beginn",
  opEnd: "OP-Ende",
  group: "Berufsgruppe",
  qualification: "Qualifikation",
  shiftStart: "Dienstbeginn",
  shiftEnd: "Dienstende",
  source: "Quelle",
  template: "Vorlage",
  name: "Name",
  fromRoom: "Aus Saal",
  demands: "Bedarfe",
  slots: "Bedarfe",
  copiedAssignments: "Übernommene Besetzungen",
  acknowledgedWarnings: "Bestätigte Warnungen",
  type: "Art",
  dateFrom: "Von",
  dateTo: "Bis",
  note: "Notiz",
  requestedStatus: "Gewünscht",
  swapPartner: "Tauschpartner",
  planChanged: "Plan geändert",
  effect: "Wirkung",
  priority: "Priorität",
  target: "Zielgruppe",
  audience: "Empfänger",
  requiresReceipt: "Lesebestätigung",
  readAt: "Gelesen am",
  title: "Titel",
  kind: "Art",
  text: "Text",
  method: "Methode",
  clockType: "Stempel",
  timestamp: "Zeitpunkt",
  previousState: "Status vorher",
  original: "Rohstempel",
  requestedTime: "Beantragt",
  reason: "Begründung",
  rawUnchanged: "Rohstempel unverändert",
  reviewNote: "Prüfkommentar",
};

const GROUP_LABELS: Record<string, string> = { PFLEGE: "Pflege", ARZT: "Ärztlicher Dienst", VERWALTUNG: "Verwaltung" };

const SOURCE_LABELS: Record<string, string> = { DIALOG: "Dialog", DRAG_DROP: "Drag & Drop", SUGGESTION: "Vorschlag" };

/** JSON lesbar machen: IDs weglassen, Schlüssel übersetzen, Listen zusammenfassen */
function readable(json: unknown): [string, string][] {
  if (!json || typeof json !== "object") return [];
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (/Id$/.test(k) || k === "id" || v === null || v === undefined || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    const label = KEY_LABELS[k] ?? k;
    let value = Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (k === "source") value = SOURCE_LABELS[value] ?? value;
    if (k === "group") value = GROUP_LABELS[value] ?? value;
    if (value === "OPEN") value = "Lücke";
    if (value === "true") value = "ja";
    if (value === "false") value = "nein";
    if (k === "timestamp") value = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "medium" }).format(new Date(value));
    if (k === "readAt") value = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "medium" }).format(new Date(value));
    if (value === "ASSIGNED") value = "besetzt";
    out.push([label, value]);
  }
  return out;
}

/** Änderungsprotokoll, neueste zuerst. Filter: ?days=1|7|30 (leer = alle), ?action=… */
export async function GET(req: Request) {
  await connection(); // immer zur Anfragezeit ausführen, nie beim Build vorrendern
  try {
    await requirePermission("AUDIT_VIEW");
    const sp = new URL(req.url).searchParams;
    const days = Number(sp.get("days"));
    const action = sp.get("action");
    const rows = await db.auditLog.findMany({
      where: {
        ...(days > 0 ? { createdAt: { gte: new Date(Date.now() - days * 86400000) } } : {}),
        ...(action && action !== "ALLE" ? { action } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { id: true, createdAt: true, action: true, entityType: true, beforeJson: true, afterJson: true, actor: { select: { name: true } } },
    });
    const items: AuditItem[] = rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      actor: r.actor?.name ?? null,
      action: r.action,
      actionLabel: ACTION_LABELS[r.action] ?? r.action,
      entityType: r.entityType,
      before: readable(r.beforeJson),
      after: readable(r.afterJson),
    }));
    const actions = await db.auditLog.findMany({ distinct: ["action"], select: { action: true } });
    return NextResponse.json({
      items,
      actions: actions.map((a) => ({ value: a.action, label: ACTION_LABELS[a.action] ?? a.action })),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
