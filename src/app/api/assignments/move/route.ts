import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { ensureDraft } from "@/lib/plan/draft";
import { checkAssignments } from "@/lib/plan/rules-engine";
import { slotLabel } from "@/lib/plan/slot-label";

type Body = { assignmentId?: string; toSlotId?: string; acceptWarnings?: boolean };

/**
 * Umbesetzen per Drag & Drop: Person von einem Slot auf eine offene Lücke verschieben.
 * Alter Slot wird per Trigger wieder OPEN, neuer Slot ASSIGNED. Gleiche Regelprüfung wie beim Zuweisen;
 * die eigene bisherige Schicht zählt dabei nicht als Überschneidung.
 */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const body = await readJson<Body>(req);
    if (!body.assignmentId || !body.toSlotId) throw new ApiError(400, "assignmentId und toSlotId sind erforderlich");

    const out = await db.$transaction(async (tx) => {
      const source = await tx.assignment.findUnique({
        where: { id: body.assignmentId },
        select: {
          id: true,
          userId: true,
          demandSlotId: true,
          user: { select: { name: true } },
          planVersion: { select: { status: true } },
          demandSlot: { select: { roomSchedule: { select: { date: true } } } },
        },
      });
      if (!source) throw new ApiError(404, "Zuweisung nicht gefunden");
      if (source.demandSlotId === body.toSlotId) throw new ApiError(400, "Quelle und Ziel sind identisch");

      const target = await tx.demandSlot.findUnique({
        where: { id: body.toSlotId },
        select: {
          id: true,
          requiredProfessionGroup: true,
          requiredQualificationId: true,
          requiredQualification: { select: { name: true } },
          shiftStart: true,
          shiftEnd: true,
          roomSchedule: { select: { date: true } },
        },
      });
      if (!target) throw new ApiError(404, "Ziel-Bedarf nicht gefunden");

      const draft = await ensureDraft(tx, source.demandSlot.roomSchedule.date, actor.id);
      const targetDraft = await ensureDraft(tx, target.roomSchedule.date, actor.id);

      // Quelle im Entwurf (bei Anzeige einer Veröffentlichung: die Entwurfskopie)
      const draftSource =
        source.planVersion.status === "DRAFT"
          ? { id: source.id }
          : await tx.assignment.findFirst({
              where: { planVersionId: draft.id, demandSlotId: source.demandSlotId, userId: source.userId },
              select: { id: true },
            });
      if (!draftSource) throw new ApiError(409, "Diese Besetzung existiert im Entwurf nicht mehr");

      const taken = await tx.assignment.findUnique({
        where: { demandSlotId_planVersionId: { demandSlotId: target.id, planVersionId: targetDraft.id } },
        select: { user: { select: { name: true } } },
      });
      if (taken) throw new ApiError(409, `Ziel ist bereits mit ${taken.user.name} besetzt`);

      const { result } = await checkAssignments(tx, target, [source.userId], targetDraft.id, [source.demandSlotId]);
      const check = result.get(source.userId)!;
      if (check.blocks.length) throw new ApiError(422, "Umbesetzen durch Regel gesperrt", { blocks: check.blocks });
      if (check.warnings.length && !body.acceptWarnings) {
        throw new ApiError(409, "Warnungen bestätigen", { needsConfirmation: true, warnings: check.warnings });
      }

      await tx.assignment.delete({ where: { id: draftSource.id } });
      const created = await tx.assignment.create({
        data: { demandSlotId: target.id, userId: source.userId, planVersionId: targetDraft.id, assignedById: actor.id },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "ASSIGNMENT_MOVED",
          entityType: "Assignment",
          entityId: created.id,
          beforeJson: { slot: await slotLabel(tx, source.demandSlotId), demandSlotId: source.demandSlotId, userId: source.userId, userName: source.user.name },
          afterJson: {
            slot: await slotLabel(tx, target.id),
            demandSlotId: target.id,
            userId: source.userId,
            userName: source.user.name,
            previousSlotStatus: "OPEN",
            acknowledgedWarnings: check.warnings,
            source: "DRAG_DROP",
          },
        },
      });
      return { id: created.id };
    });
    return NextResponse.json(out, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
