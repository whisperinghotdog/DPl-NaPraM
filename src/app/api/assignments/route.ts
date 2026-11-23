import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { ensureDraft } from "@/lib/plan/draft";
import { checkAssignments } from "@/lib/plan/rules-engine";
import { slotLabel } from "@/lib/plan/slot-label";

type Body = { demandSlotId?: string; userId?: string; acceptWarnings?: boolean; source?: "DIALOG" | "DRAG_DROP" | "SUGGESTION" };

const SOURCES = ["DIALOG", "DRAG_DROP", "SUGGESTION"];

/** Person einem Bedarf im Entwurf zuweisen (Regeln: BLOCK sperrt, WARN braucht Bestätigung) */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const body = await readJson<Body>(req);
    if (!body.demandSlotId || !body.userId) throw new ApiError(400, "demandSlotId und userId sind erforderlich");

    const created = await db.$transaction(async (tx) => {
      const slot = await tx.demandSlot.findUnique({
        where: { id: body.demandSlotId },
        select: {
          id: true,
          label: true,
          requiredProfessionGroup: true,
          requiredQualificationId: true,
          requiredQualification: { select: { name: true } },
          shiftStart: true,
          shiftEnd: true,
          roomSchedule: { select: { date: true } },
        },
      });
      if (!slot) throw new ApiError(404, "Bedarf nicht gefunden");
      const user = await tx.user.findFirst({ where: { id: body.userId, isActive: true }, select: { id: true, name: true } });
      if (!user) throw new ApiError(404, "Person nicht gefunden");

      const draft = await ensureDraft(tx, slot.roomSchedule.date, actor.id);
      const taken = await tx.assignment.findUnique({
        where: { demandSlotId_planVersionId: { demandSlotId: slot.id, planVersionId: draft.id } },
        select: { user: { select: { name: true } } },
      });
      if (taken) throw new ApiError(409, `Bedarf ist im Entwurf bereits mit ${taken.user.name} besetzt`);

      const { result } = await checkAssignments(tx, slot, [user.id], draft.id);
      const check = result.get(user.id)!;
      if (check.blocks.length) throw new ApiError(422, "Zuweisung durch Regel gesperrt", { blocks: check.blocks });
      if (check.warnings.length && !body.acceptWarnings) {
        throw new ApiError(409, "Warnungen bestätigen", { needsConfirmation: true, warnings: check.warnings });
      }

      const a = await tx.assignment.create({
        data: { demandSlotId: slot.id, userId: user.id, planVersionId: draft.id, assignedById: actor.id },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "ASSIGNMENT_CREATED",
          entityType: "Assignment",
          entityId: a.id,
          afterJson: {
            slot: await slotLabel(tx, slot.id),
            demandSlotId: slot.id,
            userId: user.id,
            userName: user.name,
            planVersionId: draft.id,
            acknowledgedWarnings: check.warnings,
            source: SOURCES.includes(body.source ?? "") ? body.source : "DIALOG",
          },
        },
      });
      return a;
    });

    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
