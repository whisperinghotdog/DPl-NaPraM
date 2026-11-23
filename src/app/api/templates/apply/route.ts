import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { ensureDraft } from "@/lib/plan/draft";
import { isIsoDate, parseDay } from "@/lib/plan/params";
import { upsertProgram, type DemandInput } from "@/lib/plan/program";

type Body = { templateId?: string; roomId?: string; dates?: string[] };

/**
 * Vorlage auf Saal + Tag(e) anwenden: legt je Tag RoomSchedule und alle DemandSlots als offene Lücken im Entwurf an.
 * Tage, an denen der Saal schon ein Programm hat, werden übersprungen (keine Doppelbedarfe).
 */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const b = await readJson<Body>(req);
    if (!b.templateId || !b.roomId) throw new ApiError(400, "Vorlage und Saal sind erforderlich");
    const dates = [...new Set(b.dates ?? [])];
    if (dates.length === 0 || dates.length > 14 || !dates.every(isIsoDate)) throw new ApiError(400, "1–14 gültige Tage auswählen");

    const [tpl, room] = await Promise.all([
      db.shiftTemplate.findUnique({
        where: { id: b.templateId },
        select: {
          name: true,
          opStartTime: true,
          opEndTime: true,
          demands: {
            select: {
              label: true,
              requiredProfessionGroup: true,
              requiredQualificationId: true,
              requiredQualification: { select: { name: true } },
              shiftStartTime: true,
              shiftEndTime: true,
              count: true,
            },
          },
        },
      }),
      db.operatingRoom.findFirst({ where: { id: b.roomId, isActive: true }, select: { id: true, name: true } }),
    ]);
    if (!tpl) throw new ApiError(404, "Vorlage nicht gefunden");
    if (!room) throw new ApiError(404, "Saal nicht gefunden");

    const demands: DemandInput[] = tpl.demands.flatMap((d) =>
      Array.from({ length: Math.max(1, d.count) }, () => ({
        group: d.requiredProfessionGroup,
        qualificationId: d.requiredQualificationId,
        qualificationName: d.requiredQualification?.name ?? null,
        shiftStart: d.shiftStartTime,
        shiftEnd: d.shiftEndTime,
        label: d.label,
      })),
    );

    const out = await db.$transaction(async (tx) => {
      const created: string[] = [];
      const skipped: string[] = [];
      let slots = 0;
      for (const iso of dates.sort()) {
        const day = parseDay(iso);
        await ensureDraft(tx, day, actor.id);
        const r = await upsertProgram(tx, {
          actorId: actor.id,
          roomId: room.id,
          roomName: room.name,
          day,
          opStart: tpl.opStartTime,
          opEnd: tpl.opEndTime,
          demands,
          source: `Vorlage: ${tpl.name}`,
          skipIfExists: true,
        });
        if (r.skipped) {
          skipped.push(iso);
          continue;
        }
        created.push(iso);
        slots += r.slotIds.length;
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "TEMPLATE_APPLIED",
            entityType: "RoomSchedule",
            entityId: r.scheduleId,
            afterJson: { template: tpl.name, room: room.name, date: iso, opStart: tpl.opStartTime, opEnd: tpl.opEndTime, slots: r.slotIds.length },
          },
        });
      }
      return { created, skipped, slots };
    });
    return NextResponse.json(out, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
