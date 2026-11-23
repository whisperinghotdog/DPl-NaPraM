import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, requirePermission } from "@/lib/api";
import { ensureDraft } from "@/lib/plan/draft";
import { slotLabel } from "@/lib/plan/slot-label";

/**
 * Besetzung entfernen: löscht NUR das Assignment im Entwurf. Der DemandSlot bleibt bestehen
 * und wird per DB-Trigger wieder OPEN (sichtbare Lücke).
 * Zeigt die UI eine Zuweisung aus einer veröffentlichten Version, wird zuerst der Entwurf angelegt
 * und dort die entsprechende Kopie entfernt – die Veröffentlichung bleibt unverändert.
 */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/assignments/[id]">) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const { id } = await ctx.params;

    const removed = await db.$transaction(async (tx) => {
      const a = await tx.assignment.findUnique({
        where: { id },
        select: {
          id: true,
          demandSlotId: true,
          userId: true,
          planVersion: { select: { id: true, status: true } },
          user: { select: { name: true } },
          demandSlot: { select: { roomSchedule: { select: { date: true } } } },
        },
      });
      if (!a) throw new ApiError(404, "Zuweisung nicht gefunden");

      let target = a;
      if (a.planVersion.status === "PUBLISHED") {
        const draft = await ensureDraft(tx, a.demandSlot.roomSchedule.date, actor.id);
        const copy = await tx.assignment.findFirst({
          where: { planVersionId: draft.id, demandSlotId: a.demandSlotId, userId: a.userId },
          select: { id: true },
        });
        if (!copy) throw new ApiError(409, "Im Entwurf ist diese Besetzung bereits entfernt");
        target = { ...a, id: copy.id, planVersion: { id: draft.id, status: "DRAFT" } };
      }

      await tx.assignment.delete({ where: { id: target.id } });
      const slot = await tx.demandSlot.findUniqueOrThrow({ where: { id: a.demandSlotId }, select: { status: true } });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "ASSIGNMENT_REMOVED",
          entityType: "Assignment",
          entityId: target.id,
          beforeJson: { slot: await slotLabel(tx, a.demandSlotId), demandSlotId: a.demandSlotId, userId: a.userId, userName: a.user.name, planVersionId: target.planVersion.id },
          afterJson: { demandSlotId: a.demandSlotId, slotStatus: slot.status },
        },
      });
      return { slotStatus: slot.status };
    });

    return NextResponse.json(removed);
  } catch (e) {
    return handleApiError(e);
  }
}
