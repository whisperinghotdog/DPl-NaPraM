import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { toIsoDay } from "@/lib/plan/params";
import { formatTime } from "@/lib/time";
import { CLOCK_LABELS, FOUR_EYES_MESSAGE } from "@/lib/time-calc";

type Body = { decision?: "APPROVE" | "REJECT"; comment?: string };

/**
 * Zeitkorrektur genehmigen/ablehnen.
 * Vier-Augen-Prinzip dreifach: UI sperrt, diese Route antwortet mit 403, SQLite-Trigger bricht ab.
 * Der Rohstempel wird niemals überschrieben – die Genehmigung wirkt nur in der effektiven Berechnung.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/time-corrections/[id]/decide">) {
  try {
    const reviewer = await requirePermission("TIME_CORRECTION_REVIEW");
    const { id } = await ctx.params;
    const b = await readJson<Body>(req);
    if (b.decision !== "APPROVE" && b.decision !== "REJECT") throw new ApiError(400, "decision muss APPROVE oder REJECT sein");
    const comment = (b.comment ?? "").trim().slice(0, 500) || null;

    const out = await db.$transaction(async (tx) => {
      const c = await tx.timeCorrectionRequest.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          requestedById: true,
          forUserId: true,
          requestedType: true,
          requestedTimestamp: true,
          day: true,
          forUser: { select: { name: true } },
          rawClockEvent: { select: { type: true, timestamp: true } },
        },
      });
      if (!c) throw new ApiError(404, "Korrekturantrag nicht gefunden");
      if (c.requestedById === reviewer.id || c.forUserId === reviewer.id) throw new ApiError(403, FOUR_EYES_MESSAGE);
      if (c.status !== "PENDING") throw new ApiError(409, "Korrekturantrag wurde bereits entschieden");

      const status = b.decision === "APPROVE" ? "APPROVED" : "REJECTED";
      try {
        await tx.timeCorrectionRequest.update({ where: { id: c.id }, data: { status, reviewedById: reviewer.id, reviewedAt: new Date(), reviewNote: comment } });
      } catch (err) {
        // Letzte Verteidigungslinie: SQLite-Trigger correction_four_eyes_update (Prisma meldet ihn als P2003)
        if ((err as { code?: string }).code === "P2003") throw new ApiError(403, FOUR_EYES_MESSAGE);
        throw err;
      }
      await tx.auditLog.create({
        data: {
          actorId: reviewer.id,
          action: status === "APPROVED" ? "CORRECTION_APPROVED" : "CORRECTION_REJECTED",
          entityType: "TimeCorrectionRequest",
          entityId: c.id,
          beforeJson: {
            status: "PENDING",
            userName: c.forUser.name,
            original: c.rawClockEvent ? `${CLOCK_LABELS[c.rawClockEvent.type]} ${formatTime(c.rawClockEvent.timestamp)}` : "kein Rohstempel (Nachmeldung)",
          },
          afterJson: {
            status,
            date: c.day ? toIsoDay(c.day) : null,
            requestedTime: `${CLOCK_LABELS[c.requestedType]} ${formatTime(c.requestedTimestamp)}`,
            reviewNote: comment,
            rawUnchanged: true,
          },
        },
      });
      return { status };
    });
    return NextResponse.json(out);
  } catch (e) {
    return handleApiError(e);
  }
}
