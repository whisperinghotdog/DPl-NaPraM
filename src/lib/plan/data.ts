import "server-only";
import type { ProfessionGroup } from "@prisma/client";
import { db } from "../db";
import { ROLE_LABELS } from "../permissions";
import { addDays, formatTime, mondayOf } from "../time";
import { parseDay, toIsoDay } from "./params";
import type { EditorContext, PlanParams, PlanPerson, PlanRoom, PlanRoomDay, PlanSlot } from "./types";

function minutesOf(d: Date): number {
  const [h, m] = formatTime(d).split(":").map(Number);
  return h * 60 + m;
}

function slotIdsFromSnapshot(json: unknown): Set<string> {
  const ids = new Set<string>();
  if (!json || typeof json !== "object") return ids;
  const snap = json as { assignments?: { slotId?: unknown }[]; openSlotIds?: unknown[] };
  for (const a of snap.assignments ?? []) if (typeof a?.slotId === "string") ids.add(a.slotId);
  for (const id of snap.openSlotIds ?? []) if (typeof id === "string") ids.add(id);
  return ids;
}

/** Zeitraum, der für die gewählte Ansicht geladen wird */
export function periodFor(p: PlanParams) {
  const day = parseDay(p.date);
  if (p.view === "monat") {
    const first = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
    const last = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0));
    return { from: first, to: last, kind: "monat" as const };
  }
  // Tag und Woche laden die ganze Woche (Mo–Sa) – der Lücken-Zähler bezieht sich auf die Woche
  const monday = mondayOf(day);
  return { from: monday, to: addDays(monday, 5), kind: "woche" as const };
}

export async function loadPlan(p: PlanParams) {
  const { from, to, kind } = periodFor(p);
  const groupFilter: ProfessionGroup[] | undefined = p.group === "ALLE" ? undefined : [p.group];

  const [locations, roomsRaw, quals, usersRaw] = await Promise.all([
    db.location.findMany({ where: { isActive: true }, orderBy: { name: "desc" }, select: { id: true, code: true, name: true } }),
    db.operatingRoom.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true, location: { select: { id: true, code: true, name: true } } },
    }),
    db.qualification.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, professionGroup: true } }),
    db.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        role: true,
        professionGroup: true,
        qualifications: { select: { qualificationId: true, validUntil: true, qualification: { select: { name: true } } } },
      },
    }),
  ]);

  const rooms: PlanRoom[] = roomsRaw.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    locationId: r.location.id,
    locationName: r.location.name,
    locationCode: r.location.code,
  }));
  const visibleRooms = rooms.filter((r) => p.loc === "ALLE" || r.locationCode === p.loc);

  // Versionen aller betroffenen Wochen
  const mondays: Date[] = [];
  for (let d = mondayOf(from); d <= to; d = addDays(d, 7)) mondays.push(d);
  const versions = await db.planVersion.findMany({
    where: { periodStart: { in: mondays } },
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      periodStart: true,
      status: true,
      label: true,
      versionMajor: true,
      versionMinor: true,
      publishedAt: true,
      snapshotJson: true,
    },
  });
  /** Slot-IDs, die zum Veröffentlichungszeitpunkt existierten (aus dem eingefrorenen Snapshot) */
  const snapshotSlotIds = new Map<string, Set<string>>();
  for (const v of versions) {
    if (v.status !== "PUBLISHED") continue;
    snapshotSlotIds.set(v.id, slotIdsFromSnapshot(v.snapshotJson));
  }
  const weekVersions = new Map<string, { draft?: (typeof versions)[number]; published?: (typeof versions)[number] }>();
  for (const m of mondays) {
    const ofWeek = versions.filter((v) => v.periodStart.getTime() === m.getTime());
    const draft = ofWeek.find((v) => v.status === "DRAFT");
    const published = ofWeek
      .filter((v) => v.status === "PUBLISHED")
      .sort((a, b) => (b.versionMajor ?? 0) - (a.versionMajor ?? 0) || (b.versionMinor ?? 0) - (a.versionMinor ?? 0))[0];
    weekVersions.set(toIsoDay(m), { draft, published });
  }
  const versionIds = versions.map((v) => v.id);

  const schedules = await db.roomSchedule.findMany({
    where: { date: { gte: from, lte: to }, operatingRoomId: { in: visibleRooms.map((r) => r.id) } },
    orderBy: [{ date: "asc" }],
    select: {
      id: true,
      date: true,
      operatingRoomId: true,
      opStart: true,
      opEnd: true,
      demandSlots: {
        where: groupFilter ? { requiredProfessionGroup: { in: groupFilter } } : undefined,
        orderBy: [{ shiftStart: "asc" }],
        select: {
          id: true,
          label: true,
          requiredProfessionGroup: true,
          requiredQualificationId: true,
          requiredQualification: { select: { name: true } },
          shiftStart: true,
          shiftEnd: true,
          _count: { select: { notes: true } },
          assignments: {
            where: { planVersionId: { in: versionIds } },
            select: { id: true, planVersionId: true, userId: true, user: { select: { name: true } } },
          },
        },
      },
    },
  });

  const userById = new Map(usersRaw.map((u) => [u.id, u]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const groupRank = (g: string) => (g === "PFLEGE" ? 0 : g === "ARZT" ? 1 : 2);

  const roomDays: PlanRoomDay[] = schedules.map((s) => {
    const room = roomById.get(s.operatingRoomId)!;
    const wv = weekVersions.get(toIsoDay(mondayOf(s.date))) ?? {};
    const effectiveId = wv.draft?.id ?? wv.published?.id;
    const slots: PlanSlot[] = [...s.demandSlots]
      .sort((a, b) => groupRank(a.requiredProfessionGroup) - groupRank(b.requiredProfessionGroup) || a.shiftStart.getTime() - b.shiftStart.getTime())
      .map((slot) => {
        const eff = slot.assignments.find((a) => a.planVersionId === effectiveId);
        const pub = slot.assignments.find((a) => a.planVersionId === wv.published?.id);
        const user = eff ? userById.get(eff.userId) : undefined;
        let change: PlanSlot["change"] = null;
        if (wv.draft && wv.published) {
          const known = snapshotSlotIds.get(wv.published.id);
          if (known && known.size > 0 && !known.has(slot.id)) change = { kind: "new" };
          else if (pub?.userId !== eff?.userId) change = { kind: "changed", publishedName: pub?.user.name ?? null };
        }
        return {
          id: slot.id,
          label: slot.label ?? "",
          requiredGroup: slot.requiredProfessionGroup,
          qualificationId: slot.requiredQualificationId,
          qualificationName: slot.requiredQualification?.name ?? null,
          shiftStart: slot.shiftStart.toISOString(),
          shiftEnd: slot.shiftEnd.toISOString(),
          startLabel: formatTime(slot.shiftStart),
          endLabel: formatTime(slot.shiftEnd),
          startMin: minutesOf(slot.shiftStart),
          endMin: minutesOf(slot.shiftEnd),
          assignee:
            eff && user
              ? {
                  assignmentId: eff.id,
                  userId: user.id,
                  name: user.name,
                  group: user.professionGroup,
                  qualMatch:
                    user.professionGroup === slot.requiredProfessionGroup &&
                    (!slot.requiredQualificationId ||
                      user.qualifications.some(
                        (q) => q.qualificationId === slot.requiredQualificationId && (!q.validUntil || q.validUntil >= s.date),
                      )),
                }
              : null,
          change,
          noteCount: slot._count.notes,
        };
      });
    return {
      scheduleId: s.id,
      date: toIsoDay(s.date),
      roomId: room.id,
      roomName: room.name,
      locationId: room.locationId,
      locationName: room.locationName,
      opStartLabel: formatTime(s.opStart),
      opEndLabel: formatTime(s.opEnd),
      opStartMin: minutesOf(s.opStart),
      opEndMin: minutesOf(s.opEnd),
      slots,
    };
  });

  // Wochenauslastung je Person (Fokuswoche, alle Standorte, Entwurf sonst Veröffentlichung)
  const focusWeek = weekVersions.get(toIsoDay(mondayOf(parseDay(p.date)))) ?? {};
  const focusVersionId = focusWeek.draft?.id ?? focusWeek.published?.id;
  const focusMonday = mondayOf(parseDay(p.date));
  const loadRows = focusVersionId
    ? await db.assignment.findMany({
        where: { planVersionId: focusVersionId },
        select: { userId: true, demandSlot: { select: { roomSchedule: { select: { date: true } } } } },
      })
    : [];
  const loadMap = new Map<string, Set<string>>();
  for (const r of loadRows) {
    const set = loadMap.get(r.userId) ?? new Set<string>();
    set.add(r.demandSlot.roomSchedule.date.toISOString());
    loadMap.set(r.userId, set);
  }
  const programDays = await db.roomSchedule.findMany({
    where: { date: { gte: focusMonday, lt: addDays(focusMonday, 7) } },
    distinct: ["date"],
    select: { date: true },
  });

  const persons: PlanPerson[] = usersRaw
    .filter((u) => !groupFilter || groupFilter.includes(u.professionGroup))
    .map((u) => ({
      id: u.id,
      name: u.name,
      role: ROLE_LABELS[u.role],
      group: u.professionGroup,
      qualifications: u.qualifications.map((q) => q.qualification.name),
      load: loadMap.get(u.id)?.size ?? 0,
    }));

  const allSlots = roomDays.flatMap((rd) => rd.slots);
  const gapCount = allSlots.filter((s) => !s.assignee).length;

  const editor: EditorContext = {
    canEdit: false, // wird in der Seite anhand der Demo-Rechte gesetzt
    rooms,
    qualifications: quals.map((q) => ({ id: q.id, name: q.name, group: q.professionGroup })),
  };

  return {
    kind,
    from: toIsoDay(from),
    to: toIsoDay(to),
    locations,
    rooms: visibleRooms,
    roomDays,
    persons,
    weekProgramDays: programDays.length,
    gapCount,
    slotCount: allSlots.length,
    focusVersions: {
      draft: focusWeek.draft ? { id: focusWeek.draft.id } : null,
      published: focusWeek.published
        ? { id: focusWeek.published.id, label: focusWeek.published.label, publishedAt: focusWeek.published.publishedAt?.toISOString() ?? null }
        : null,
    },
    editor,
  };
}

export type PlanData = Awaited<ReturnType<typeof loadPlan>>;
