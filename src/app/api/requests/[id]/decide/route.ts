import { NextResponse } from "next/server";
import type { PlanVisibleStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { ensureDraft } from "@/lib/plan/draft";
import { toIsoDay } from "@/lib/plan/params";
import { checkAssignments } from "@/lib/plan/rules-engine";
import { slotLabel } from "@/lib/plan/slot-label";
import { REQUEST_TYPE_LABELS } from "@/lib/staff";

type Body = { decision?: "APPROVE" | "REJECT"; comment?: string; acceptWarnings?: boolean };

/**
 * Antrag genehmigen oder ablehnen. Erst die Genehmigung macht den Antrag wirksam:
 * - Urlaub/Verfügbarkeit: planVisibleStatus wird gesetzt (Plan-Prüfung zeigt Konflikte als Warnung)
 * - Tausch: wird im aktuellen ENTWURF ausgeführt (Partner übernimmt bzw. Dienst wird zur Lücke) – nie in einer Veröffentlichung
 * - Wunsch: wird vermerkt, keine automatische Planänderung
 */
export async function POST(req: Request, ctx: RouteContext<"/api/requests/[id]/decide">) {
  try {
    const actor = await requirePermission("REQUEST_DECIDE");
    const { id } = await ctx.params;
    const b = await readJson<Body>(req);
    if (b.decision !== "APPROVE" && b.decision !== "REJECT") throw new ApiError(400, "decision muss APPROVE oder REJECT sein");
    const comment = (b.comment ?? "").trim().slice(0, 500) || null;

    const out = await db.$transaction(async (tx) => {
      const r = await tx.staffRequest.findUnique({
        where: { id },
        select: {
          id: true,
          type: true,
          status: true,
          userId: true,
          dateFrom: true,
          dateTo: true,
          requestedStatus: true,
          demandSlotId: true,
          swapWithUserId: true,
          user: { select: { name: true } },
          swapWithUser: { select: { name: true } },
        },
      });
      if (!r) throw new ApiError(404, "Antrag nicht gefunden");
      if (r.status !== "PENDING") throw new ApiError(409, "Antrag wurde bereits entschieden");
      if (r.userId === actor.id) throw new ApiError(403, "Eigene Anträge entscheidet eine andere Person (Vier-Augen-Prinzip)");

      let effect = "keine Planänderung";
      let planVisibleStatus: PlanVisibleStatus | null = null;

      if (b.decision === "APPROVE") {
        if (r.type === "VACATION" || r.type === "AVAILABILITY") {
          planVisibleStatus = r.requestedStatus ?? null;
          effect = planVisibleStatus
            ? `Planwirkung aktiv: ${planVisibleStatus === "VERFUEGBAR" ? "verfügbar" : planVisibleStatus === "ABWESEND" ? "abwesend" : "nicht verfügbar"} ${toIsoDay(r.dateFrom)}–${toIsoDay(r.dateTo)}`
            : "ohne Planwirkung (kein gewünschter Status hinterlegt)";
        } else if (r.type === "WISH") {
          effect = "Wunsch vermerkt – keine automatische Planänderung";
        } else if (r.type === "SWAP") {
          if (!r.demandSlotId) throw new ApiError(409, "Antrag enthält keinen Dienst");
          const slot = await tx.demandSlot.findUnique({
            where: { id: r.demandSlotId },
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
          if (!slot) throw new ApiError(409, "Der Dienst existiert nicht mehr");
          const draft = await ensureDraft(tx, slot.roomSchedule.date, actor.id);
          const current = await tx.assignment.findFirst({ where: { planVersionId: draft.id, demandSlotId: slot.id, userId: r.userId }, select: { id: true } });
          if (!current) throw new ApiError(409, `Im Entwurf ist ${r.user.name} nicht mehr auf diesem Dienst eingeteilt`);
          const label = await slotLabel(tx, slot.id);

          if (r.swapWithUserId) {
            const { result } = await checkAssignments(tx, slot, [r.swapWithUserId], draft.id, [slot.id]);
            const check = result.get(r.swapWithUserId)!;
            if (check.blocks.length) throw new ApiError(422, "Tausch durch Regel gesperrt", { blocks: check.blocks });
            if (check.warnings.length && !b.acceptWarnings) throw new ApiError(409, "Warnungen bestätigen", { needsConfirmation: true, warnings: check.warnings });
            await tx.assignment.delete({ where: { id: current.id } });
            const created = await tx.assignment.create({
              data: { demandSlotId: slot.id, userId: r.swapWithUserId, planVersionId: draft.id, assignedById: actor.id, note: "Diensttausch (genehmigter Antrag)" },
            });
            await tx.auditLog.create({
              data: {
                actorId: actor.id,
                action: "SWAP_EXECUTED",
                entityType: "Assignment",
                entityId: created.id,
                beforeJson: { slot: label, userName: r.user.name },
                afterJson: { slot: label, userName: r.swapWithUser?.name ?? null, source: "SWAP_REQUEST", acknowledgedWarnings: check.warnings },
              },
            });
            effect = `Im Entwurf übernimmt ${r.swapWithUser?.name} den Dienst (${label}) – wirksam für Mitarbeitende nach Veröffentlichung`;
          } else {
            await tx.assignment.delete({ where: { id: current.id } });
            await tx.auditLog.create({
              data: {
                actorId: actor.id,
                action: "SWAP_EXECUTED",
                entityType: "Assignment",
                entityId: current.id,
                beforeJson: { slot: label, userName: r.user.name },
                afterJson: { slot: label, slotStatus: "OPEN", source: "SWAP_REQUEST" },
              },
            });
            effect = `Dienst im Entwurf freigegeben (${label}) – als offene Lücke zur Neubesetzung`;
          }
        }
      }

      await tx.staffRequest.update({
        where: { id: r.id },
        data: { status: b.decision === "APPROVE" ? "APPROVED" : "REJECTED", planVisibleStatus, decidedById: actor.id, decidedAt: new Date() },
      });
      if (comment) {
        await tx.planNote.create({
          data: { kind: "ANTRAG_ENTSCHEIDUNG", body: comment, authorId: actor.id, targetUserId: r.userId, staffRequestId: r.id },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: b.decision === "APPROVE" ? "REQUEST_APPROVED" : "REQUEST_REJECTED",
          entityType: "StaffRequest",
          entityId: r.id,
          beforeJson: { status: "PENDING" },
          afterJson: {
            status: b.decision === "APPROVE" ? "APPROVED" : "REJECTED",
            type: REQUEST_TYPE_LABELS[r.type],
            userName: r.user.name,
            comment,
            effect: b.decision === "APPROVE" ? effect : null,
          },
        },
      });
      return { status: b.decision === "APPROVE" ? "APPROVED" : "REJECTED", effect: b.decision === "APPROVE" ? effect : null };
    });
    return NextResponse.json(out);
  } catch (e) {
    return handleApiError(e);
  }
}
