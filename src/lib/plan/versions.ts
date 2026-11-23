import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { formatTime } from "../time";
import { toIsoDay } from "./params";

type Client = Prisma.TransactionClient | typeof db;

export type VersionRef = {
  id: string;
  status: "DRAFT" | "PUBLISHED";
  label: string | null;
  versionMajor: number | null;
  versionMinor: number | null;
  publishedAt: Date | null;
  snapshotJson: Prisma.JsonValue | null;
};

const VERSION_SELECT = {
  id: true,
  status: true,
  label: true,
  versionMajor: true,
  versionMinor: true,
  publishedAt: true,
  snapshotJson: true,
} as const;

/** Entwurf und letzte Veröffentlichung einer Woche */
export async function getWeekVersions(c: Client, monday: Date) {
  const all = (await c.planVersion.findMany({
    where: { periodStart: monday },
    orderBy: { createdAt: "desc" },
    select: VERSION_SELECT,
  })) as VersionRef[];
  const draft = all.find((v) => v.status === "DRAFT") ?? null;
  const published =
    all
      .filter((v) => v.status === "PUBLISHED")
      .sort((a, b) => (b.versionMajor ?? 0) - (a.versionMajor ?? 0) || (b.versionMinor ?? 0) - (a.versionMinor ?? 0))[0] ?? null;
  return { draft, published };
}

export function slotIdsFromSnapshot(json: unknown): Set<string> {
  const ids = new Set<string>();
  if (!json || typeof json !== "object") return ids;
  const snap = json as { assignments?: { slotId?: unknown }[]; openSlotIds?: unknown[]; slots?: { slotId?: unknown }[] };
  for (const a of snap.assignments ?? []) if (typeof a?.slotId === "string") ids.add(a.slotId);
  for (const id of snap.openSlotIds ?? []) if (typeof id === "string") ids.add(id);
  for (const s of snap.slots ?? []) if (typeof s?.slotId === "string") ids.add(s.slotId);
  return ids;
}

export function snapshotComment(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const c = (json as { comment?: unknown }).comment;
  return typeof c === "string" && c.trim() ? c : null;
}

/** Besetzungsstand: welche Slots gab es, wer war eingeteilt */
export type PlanState = { slotIds: Set<string>; assign: Map<string, { userId: string; userName: string }> };

async function assignmentsOf(c: Client, versionId: string) {
  const rows = await c.assignment.findMany({
    where: { planVersionId: versionId },
    select: { demandSlotId: true, userId: true, user: { select: { name: true } } },
  });
  return new Map(rows.map((r) => [r.demandSlotId, { userId: r.userId, userName: r.user.name }]));
}

/** Stand einer veröffentlichten Version (Zuweisungen + Slot-Bestand laut Snapshot) */
export async function stateOfPublished(c: Client, v: VersionRef): Promise<PlanState> {
  const assign = await assignmentsOf(c, v.id);
  const slotIds = slotIdsFromSnapshot(v.snapshotJson);
  for (const k of assign.keys()) slotIds.add(k);
  return { slotIds, assign };
}

/** Aktueller Stand der Woche: alle existierenden Slots + Zuweisungen des Entwurfs (sonst der Veröffentlichung) */
export async function stateOfCurrent(c: Client, monday: Date, versionId: string | null): Promise<PlanState> {
  const slots = await c.demandSlot.findMany({
    where: { roomSchedule: { date: { gte: monday, lt: new Date(monday.getTime() + 7 * 86400000) } } },
    select: { id: true },
  });
  const assign = versionId ? await assignmentsOf(c, versionId) : new Map();
  return { slotIds: new Set(slots.map((s) => s.id)), assign };
}

export type DiffKind = "NEUE_BESETZUNG" | "NEUE_LUECKE" | "UMBESETZUNG" | "NEUER_BEDARF" | "BEDARF_ENTFERNT";

export type DiffEntry = { slotId: string; kind: DiffKind; before: string | null; after: string | null };

export function diffStates(prev: PlanState, cur: PlanState): DiffEntry[] {
  const out: DiffEntry[] = [];
  for (const id of cur.slotIds) {
    const a = prev.assign.get(id);
    const b = cur.assign.get(id);
    if (!prev.slotIds.has(id)) {
      out.push({ slotId: id, kind: "NEUER_BEDARF", before: null, after: b?.userName ?? null });
    } else if (!a && b) out.push({ slotId: id, kind: "NEUE_BESETZUNG", before: null, after: b.userName });
    else if (a && !b) out.push({ slotId: id, kind: "NEUE_LUECKE", before: a.userName, after: null });
    else if (a && b && a.userId !== b.userId) out.push({ slotId: id, kind: "UMBESETZUNG", before: a.userName, after: b.userName });
  }
  for (const id of prev.slotIds) {
    if (!cur.slotIds.has(id)) out.push({ slotId: id, kind: "BEDARF_ENTFERNT", before: prev.assign.get(id)?.userName ?? null, after: null });
  }
  return out;
}

export const DIFF_LABELS: Record<DiffKind, [string, string]> = {
  NEUE_BESETZUNG: ["neue Besetzung", "neue Besetzungen"],
  NEUE_LUECKE: ["neue Lücke", "neue Lücken"],
  UMBESETZUNG: ["Umbesetzung", "Umbesetzungen"],
  NEUER_BEDARF: ["neuer Bedarf", "neue Bedarfe"],
  BEDARF_ENTFERNT: ["entfernter Bedarf", "entfernte Bedarfe"],
};

export function summarizeDiff(entries: DiffEntry[]) {
  const counts = Object.fromEntries(Object.keys(DIFF_LABELS).map((k) => [k, 0])) as Record<DiffKind, number>;
  for (const e of entries) counts[e.kind] += 1;
  const text = (Object.keys(counts) as DiffKind[])
    .filter((k) => counts[k] > 0)
    .map((k) => `${counts[k]} ${DIFF_LABELS[k][counts[k] === 1 ? 0 : 1]}`)
    .join(", ");
  return { counts, total: entries.length, text: text || "keine Änderungen" };
}

export type SlotInfo = { slotId: string; date: string; room: string; location: string; demand: string; time: string; startIso: string };

/** Lesbare Beschreibung von Slots (aus der DB, ersatzweise aus Snapshots) */
export async function describeSlots(c: Client, slotIds: string[], snapshots: unknown[] = []): Promise<Map<string, SlotInfo>> {
  const rows = await c.demandSlot.findMany({
    where: { id: { in: slotIds } },
    select: {
      id: true,
      label: true,
      shiftStart: true,
      shiftEnd: true,
      requiredQualification: { select: { name: true } },
      roomSchedule: { select: { date: true, operatingRoom: { select: { name: true, location: { select: { name: true } } } } } },
    },
  });
  const map = new Map<string, SlotInfo>(
    rows.map((r) => [
      r.id,
      {
        slotId: r.id,
        date: toIsoDay(r.roomSchedule.date),
        room: r.roomSchedule.operatingRoom.name,
        location: r.roomSchedule.operatingRoom.location.name,
        demand: r.requiredQualification?.name ?? r.label ?? "",
        time: `${formatTime(r.shiftStart)}–${formatTime(r.shiftEnd)}`,
        startIso: r.shiftStart.toISOString(),
      },
    ]),
  );
  // Fallback: Slots, die es nicht mehr gibt, aus Snapshot-Daten beschreiben
  for (const snap of snapshots) {
    const s = snap as { assignments?: Record<string, unknown>[]; slots?: Record<string, unknown>[] } | null;
    for (const e of [...(s?.slots ?? []), ...(s?.assignments ?? [])]) {
      const id = e.slotId as string;
      if (!id || map.has(id) || !slotIds.includes(id)) continue;
      map.set(id, {
        slotId: id,
        date: String(e.date ?? "").slice(0, 10),
        room: String(e.room ?? "?"),
        location: String(e.location ?? ""),
        demand: String(e.demand ?? ""),
        time: e.shiftStart && e.shiftEnd ? `${formatTime(new Date(String(e.shiftStart)))}–${formatTime(new Date(String(e.shiftEnd)))}` : "",
        startIso: String(e.shiftStart ?? ""),
      });
    }
  }
  return map;
}
