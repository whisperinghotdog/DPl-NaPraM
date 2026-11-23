import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { checkWeek } from "@/lib/plan/check";
import { isIsoDate, parseDay } from "@/lib/plan/params";
import { diffStates, getWeekVersions, stateOfCurrent, stateOfPublished, summarizeDiff } from "@/lib/plan/versions";
import { addDays, formatTime, mondayOf } from "@/lib/time";

type Body = { weekStart?: string; comment?: string };

/**
 * Entwurf einer Woche als neue, nummerierte Version veröffentlichen (v1.0 → v1.1 …).
 * Voraussetzung: Recht PLAN_PUBLISH und 0 Sperren. Danach ist die Version per Trigger eingefroren.
 */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_PUBLISH");
    const b = await readJson<Body>(req);
    if (!isIsoDate(b.weekStart)) throw new ApiError(400, "weekStart ungültig");
    const monday = mondayOf(parseDay(b.weekStart));
    const comment = (b.comment ?? "").trim().slice(0, 500) || null;

    const check = await checkWeek(monday);
    if (check.blocks.length) {
      throw new ApiError(422, `Veröffentlichung gesperrt: ${check.blocks.length} Sperre(n) im Entwurf`, { blocks: check.blocks.map((x) => x.message) });
    }

    const result = await db.$transaction(async (tx) => {
      const { draft, published } = await getWeekVersions(tx, monday);
      if (!draft) throw new ApiError(409, "Kein offener Entwurf – nichts zu veröffentlichen");

      const prev = published ? await stateOfPublished(tx, published) : { slotIds: new Set<string>(), assign: new Map() };
      const cur = await stateOfCurrent(tx, monday, draft.id);
      const summary = summarizeDiff(diffStates(prev, cur));

      const major = published?.versionMajor ?? 1;
      const minor = published ? (published.versionMinor ?? 0) + 1 : 0;
      const label = `v${major}.${minor}`;
      const publishedAt = new Date();

      const slots = await tx.demandSlot.findMany({
        where: { roomSchedule: { date: { gte: monday, lt: addDays(monday, 7) } } },
        orderBy: [{ shiftStart: "asc" }],
        select: {
          id: true,
          label: true,
          requiredProfessionGroup: true,
          requiredQualification: { select: { name: true } },
          shiftStart: true,
          shiftEnd: true,
          roomSchedule: {
            select: { date: true, opStart: true, opEnd: true, operatingRoom: { select: { name: true, location: { select: { name: true } } } } },
          },
        },
      });
      const describe = (s: (typeof slots)[number]) => ({
        slotId: s.id,
        date: s.roomSchedule.date.toISOString(),
        room: s.roomSchedule.operatingRoom.name,
        location: s.roomSchedule.operatingRoom.location.name,
        demand: s.requiredQualification?.name ?? s.label ?? "",
        group: s.requiredProfessionGroup,
        shiftStart: s.shiftStart.toISOString(),
        shiftEnd: s.shiftEnd.toISOString(),
        opStart: formatTime(s.roomSchedule.opStart),
        opEnd: formatTime(s.roomSchedule.opEnd),
      });
      const snapshot = {
        label,
        comment,
        periodStart: monday.toISOString(),
        periodEnd: addDays(monday, 4).toISOString(),
        publishedAt: publishedAt.toISOString(),
        summary: summary.text,
        slots: slots.map(describe),
        assignments: slots
          .filter((s) => cur.assign.has(s.id))
          .map((s) => ({ ...describe(s), userId: cur.assign.get(s.id)!.userId, userName: cur.assign.get(s.id)!.userName })),
        openSlotIds: slots.filter((s) => !cur.assign.has(s.id)).map((s) => s.id),
      };

      await tx.planVersion.update({
        where: { id: draft.id },
        data: {
          status: "PUBLISHED",
          label,
          versionMajor: major,
          versionMinor: minor,
          snapshotJson: snapshot,
          publishedAt,
          publishedById: actor.id,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "PLAN_PUBLISHED",
          entityType: "PlanVersion",
          entityId: draft.id,
          beforeJson: { status: "DRAFT", basedOn: published?.label ?? null },
          afterJson: {
            status: "PUBLISHED",
            label,
            comment,
            changes: summary.text,
            assignments: snapshot.assignments.length,
            openSlots: snapshot.openSlotIds.length,
            warnings: check.warnings.length,
            unresolvedRules: check.unresolved.map((r) => r.name),
          },
        },
      });
      return { label, summary: summary.text, warnings: check.warnings.length };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
