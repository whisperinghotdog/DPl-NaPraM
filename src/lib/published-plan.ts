import "server-only";
import { db } from "./db";
import { toIsoDay } from "./plan/params";
import { slotIdsFromSnapshot } from "./plan/versions";
import { addDays, mondayOf } from "./time";

/** Ein Bedarf laut veröffentlichter Version (nie Entwurf) */
export type PublishedSlot = {
  slotId: string;
  dateIso: string;
  weekStartIso: string;
  versionLabel: string;
  locationId: string;
  locationName: string;
  roomId: string;
  roomName: string;
  roomSort: number;
  opStart: Date;
  opEnd: Date;
  shiftStart: Date;
  shiftEnd: Date;
  demand: string;
  assignee: { id: string; name: string } | null;
};

export type WeekSource = { weekStartIso: string; label: string | null; publishedAt: string | null };

type SnapTimes = Map<string, { shiftStart?: string; shiftEnd?: string }>;

function snapshotTimes(json: unknown): SnapTimes {
  const out: SnapTimes = new Map();
  if (!json || typeof json !== "object") return out;
  const snap = json as { slots?: { slotId?: string; shiftStart?: string; shiftEnd?: string }[]; assignments?: { slotId?: string; shiftStart?: string; shiftEnd?: string }[] };
  for (const s of [...(snap.slots ?? []), ...(snap.assignments ?? [])]) {
    if (typeof s?.slotId === "string") out.set(s.slotId, { shiftStart: s.shiftStart, shiftEnd: s.shiftEnd });
  }
  return out;
}

/**
 * Alle Bedarfe der jeweils letzten veröffentlichten Version je Woche im Zeitraum [fromDay, toDay].
 * Grundlage: Slot-IDs aus dem Snapshot + eingefrorene Zuweisungen der Version (Trigger-geschützt).
 * Dienstzeiten bevorzugt aus dem Snapshot (Stand der Veröffentlichung), sonst aus dem Bedarfs-Datensatz.
 */
export async function loadPublishedSlots(fromDay: Date, toDay: Date): Promise<{ slots: PublishedSlot[]; weeks: WeekSource[] }> {
  const firstMonday = mondayOf(fromDay);
  const lastMonday = mondayOf(toDay);
  const versions = await db.planVersion.findMany({
    where: { status: "PUBLISHED", periodStart: { gte: firstMonday, lte: lastMonday } },
    orderBy: [{ periodStart: "asc" }, { versionMajor: "desc" }, { versionMinor: "desc" }],
    select: { id: true, periodStart: true, label: true, publishedAt: true, snapshotJson: true },
  });
  const latest = new Map<string, (typeof versions)[number]>();
  for (const v of versions) if (!latest.has(toIsoDay(v.periodStart))) latest.set(toIsoDay(v.periodStart), v);

  const weeks: WeekSource[] = [];
  for (let m = firstMonday; m <= lastMonday; m = addDays(m, 7)) {
    const v = latest.get(toIsoDay(m));
    weeks.push({ weekStartIso: toIsoDay(m), label: v?.label ?? null, publishedAt: v?.publishedAt?.toISOString() ?? null });
  }

  const chosen = [...latest.values()];
  if (!chosen.length) return { slots: [], weeks };

  const assignments = await db.assignment.findMany({
    where: { planVersionId: { in: chosen.map((v) => v.id) } },
    select: { demandSlotId: true, planVersionId: true, user: { select: { id: true, name: true } } },
  });
  const assignBy = new Map(assignments.map((a) => [`${a.planVersionId}:${a.demandSlotId}`, a.user]));

  const slotVersion = new Map<string, (typeof chosen)[number]>();
  const times = new Map<string, { shiftStart?: string; shiftEnd?: string }>();
  for (const v of chosen) {
    for (const id of slotIdsFromSnapshot(v.snapshotJson)) slotVersion.set(id, v);
    for (const [id, t] of snapshotTimes(v.snapshotJson)) times.set(id, t);
  }
  for (const a of assignments) {
    const v = chosen.find((x) => x.id === a.planVersionId);
    if (v) slotVersion.set(a.demandSlotId, v);
  }

  const rows = await db.demandSlot.findMany({
    where: { id: { in: [...slotVersion.keys()] }, roomSchedule: { date: { gte: fromDay, lte: toDay } } },
    select: {
      id: true,
      label: true,
      shiftStart: true,
      shiftEnd: true,
      requiredQualification: { select: { name: true } },
      roomSchedule: {
        select: {
          date: true,
          opStart: true,
          opEnd: true,
          operatingRoom: { select: { id: true, name: true, sortOrder: true, location: { select: { id: true, name: true } } } },
        },
      },
    },
  });

  const slots = rows
    .map((r): PublishedSlot => {
      const v = slotVersion.get(r.id)!;
      const t = times.get(r.id);
      return {
        slotId: r.id,
        dateIso: toIsoDay(r.roomSchedule.date),
        weekStartIso: toIsoDay(v.periodStart),
        versionLabel: v.label ?? "?",
        locationId: r.roomSchedule.operatingRoom.location.id,
        locationName: r.roomSchedule.operatingRoom.location.name,
        roomId: r.roomSchedule.operatingRoom.id,
        roomName: r.roomSchedule.operatingRoom.name,
        roomSort: r.roomSchedule.operatingRoom.sortOrder,
        opStart: r.roomSchedule.opStart,
        opEnd: r.roomSchedule.opEnd,
        shiftStart: t?.shiftStart ? new Date(t.shiftStart) : r.shiftStart,
        shiftEnd: t?.shiftEnd ? new Date(t.shiftEnd) : r.shiftEnd,
        demand: r.requiredQualification?.name ?? r.label ?? "",
        assignee: assignBy.get(`${v.id}:${r.id}`) ?? null,
      };
    })
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso) || a.roomSort - b.roomSort || a.shiftStart.getTime() - b.shiftStart.getTime());
  return { slots, weeks };
}

export const slotMinutes = (s: PublishedSlot) => Math.max(0, Math.round((s.shiftEnd.getTime() - s.shiftStart.getTime()) / 60_000));
