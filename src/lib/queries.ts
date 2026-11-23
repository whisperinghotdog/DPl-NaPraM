import "server-only";
import { db } from "./db";
import { UNRESOLVED_RULE_WHERE } from "./rules";
import { addDays } from "./time";

/** Wochenbereich als [Montag, Samstag) für Kalendertag-Felder */
function weekRange(week: Date[]) {
  return { gte: week[0], lt: addDays(week[4], 1) };
}

export async function getCurrentPlanVersions(monday: Date) {
  const [published, draft] = await Promise.all([
    db.planVersion.findFirst({
      where: { periodStart: monday, status: "PUBLISHED" },
      orderBy: [{ versionMajor: "desc" }, { versionMinor: "desc" }],
      select: { id: true, label: true, publishedAt: true, publishedBy: { select: { name: true } } },
    }),
    db.planVersion.findFirst({
      where: { periodStart: monday, status: "DRAFT" },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, basedOn: { select: { label: true } } },
    }),
  ]);
  return { published, draft };
}

export async function getOverview(week: Date[]) {
  const range = weekRange(week);
  const monday = week[0];

  const [locations, rooms, slotsTotal, openSlots, unresolvedRules, pendingRequests, pendingCorrections, versions] = await Promise.all([
    db.location.count({ where: { isActive: true } }),
    db.operatingRoom.count({ where: { isActive: true } }),
    db.demandSlot.count({ where: { roomSchedule: { date: range } } }),
    db.demandSlot.findMany({
      where: { status: "OPEN", roomSchedule: { date: range } },
      orderBy: [{ roomSchedule: { date: "asc" } }, { shiftStart: "asc" }],
      select: {
        id: true,
        label: true,
        shiftStart: true,
        shiftEnd: true,
        requiredQualification: { select: { name: true } },
        roomSchedule: { select: { date: true, operatingRoom: { select: { name: true, location: { select: { name: true } } } } } },
      },
    }),
    db.ruleConfig.count({ where: UNRESOLVED_RULE_WHERE }),
    db.staffRequest.count({ where: { status: "PENDING" } }),
    db.timeCorrectionRequest.count({ where: { status: "PENDING" } }),
    getCurrentPlanVersions(monday),
  ]);

  // Unterschiede Entwurf ↔ letzte Veröffentlichung (Slot+Person)
  let draftChanges = 0;
  if (versions.draft && versions.published) {
    const [a, b] = await Promise.all([
      db.assignment.findMany({ where: { planVersionId: versions.published.id }, select: { demandSlotId: true, userId: true } }),
      db.assignment.findMany({ where: { planVersionId: versions.draft.id }, select: { demandSlotId: true, userId: true } }),
    ]);
    const key = (x: { demandSlotId: string; userId: string }) => `${x.demandSlotId}:${x.userId}`;
    const setA = new Set(a.map(key));
    const setB = new Set(b.map(key));
    draftChanges = [...setA].filter((k) => !setB.has(k)).length + [...setB].filter((k) => !setA.has(k)).length;
  }

  const directive = await db.directive.findFirst({
    where: { requiresReceipt: true },
    orderBy: { createdAt: "desc" },
    select: { title: true, targetProfessionGroup: true, targetRole: true, _count: { select: { receipts: true } } },
  });
  const directiveAudience = directive
    ? await db.user.count({
        where: {
          isActive: true,
          ...(directive.targetProfessionGroup ? { professionGroup: directive.targetProfessionGroup } : {}),
          ...(directive.targetRole ? { role: directive.targetRole } : {}),
        },
      })
    : 0;

  return {
    locations,
    rooms,
    slotsTotal,
    openSlots,
    unresolvedRules,
    pendingRequests,
    pendingCorrections,
    versions,
    draftChanges,
    directive: directive ? { title: directive.title, read: directive._count.receipts, audience: directiveAudience } : null,
  };
}

/** Wochenplan (Entwurf) für die Lesesicht – bewusst ohne sensible Felder */
export async function getWeekPlan(week: Date[]) {
  const monday = week[0];
  const versions = await getCurrentPlanVersions(monday);
  const versionIds = [versions.draft?.id, versions.published?.id].filter((x): x is string => Boolean(x));

  const [rooms, schedules] = await Promise.all([
    db.operatingRoom.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, location: { select: { name: true } } },
    }),
    db.roomSchedule.findMany({
      where: { date: weekRange(week) },
      select: {
        id: true,
        date: true,
        operatingRoomId: true,
        opStart: true,
        opEnd: true,
        demandSlots: {
          orderBy: { requiredProfessionGroup: "desc" },
          select: {
            id: true,
            label: true,
            status: true,
            shiftStart: true,
            shiftEnd: true,
            requiredProfessionGroup: true,
            requiredQualification: { select: { name: true } },
            assignments: {
              where: { planVersionId: { in: versionIds } },
              select: { planVersionId: true, user: { select: { id: true, name: true } } },
            },
          },
        },
      },
    }),
  ]);

  return { versions, rooms, schedules };
}
