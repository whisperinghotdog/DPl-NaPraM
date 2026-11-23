import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission, requireUser } from "@/lib/api";
import { hasPermission } from "@/lib/permissions";
import { isIsoDate, parseDay } from "@/lib/plan/params";
import { publishedAssignmentOf } from "@/lib/plan/published";
import { slotLabel } from "@/lib/plan/slot-label";
import { mondayOf } from "@/lib/time";

/** Hinweise & Rückfragen zu einem Dienst (für die Disposition) */
export async function GET(req: Request) {
  await connection();
  try {
    await requirePermission("PLAN_EDIT");
    const slotId = new URL(req.url).searchParams.get("slotId");
    if (!slotId) throw new ApiError(400, "slotId fehlt");
    const notes = await db.planNote.findMany({
      where: { demandSlotId: slotId },
      orderBy: { createdAt: "asc" },
      select: { id: true, kind: true, body: true, createdAt: true, author: { select: { name: true } }, targetUser: { select: { name: true } } },
    });
    return NextResponse.json(
      notes.map((n) => ({ id: n.id, kind: n.kind, body: n.body, createdAt: n.createdAt.toISOString(), author: n.author.name, target: n.targetUser?.name ?? null })),
    );
  } catch (e) {
    return handleApiError(e);
  }
}

type Body = { kind?: "DISPO_HINWEIS" | "RUECKFRAGE"; body?: string; demandSlotId?: string; targetUserId?: string; weekStart?: string };

/**
 * Neuer Hinweis (Disposition, Recht PLAN_EDIT) oder Rückfrage (Mitarbeitende zu einem eigenen veröffentlichten Dienst).
 * Hinweise ändern den Plan nicht.
 */
export async function POST(req: Request) {
  try {
    const me = await requireUser();
    const b = await readJson<Body>(req);
    const text = (b.body ?? "").trim();
    if (text.length < 2 || text.length > 500) throw new ApiError(400, "Text: 2–500 Zeichen");

    let data: { kind: "DISPO_HINWEIS" | "RUECKFRAGE"; demandSlotId: string | null; targetUserId: string | null; weekStart: Date | null };
    if (b.kind === "RUECKFRAGE") {
      if (!b.demandSlotId) throw new ApiError(400, "Dienst fehlt");
      const own = await publishedAssignmentOf(db, b.demandSlotId, me.id);
      if (!own) throw new ApiError(403, "Rückfragen sind nur zu eigenen veröffentlichten Diensten möglich");
      data = { kind: "RUECKFRAGE", demandSlotId: b.demandSlotId, targetUserId: me.id, weekStart: mondayOf(own.date) };
    } else if (b.kind === "DISPO_HINWEIS") {
      if (!hasPermission(me.permissions, "PLAN_EDIT")) throw new ApiError(403, "Recht fehlt: PLAN_EDIT");
      if (b.demandSlotId) {
        const slot = await db.demandSlot.findUnique({ where: { id: b.demandSlotId }, select: { roomSchedule: { select: { date: true } } } });
        if (!slot) throw new ApiError(404, "Dienst nicht gefunden");
        data = { kind: "DISPO_HINWEIS", demandSlotId: b.demandSlotId, targetUserId: b.targetUserId ?? null, weekStart: mondayOf(slot.roomSchedule.date) };
      } else {
        if (!b.targetUserId || !isIsoDate(b.weekStart)) throw new ApiError(400, "Person und Woche erforderlich");
        data = { kind: "DISPO_HINWEIS", demandSlotId: null, targetUserId: b.targetUserId, weekStart: mondayOf(parseDay(b.weekStart)) };
      }
    } else {
      throw new ApiError(400, "kind ungültig");
    }

    const note = await db.$transaction(async (tx) => {
      const n = await tx.planNote.create({ data: { ...data, body: text, authorId: me.id }, select: { id: true } });
      const target = data.targetUserId ? await tx.user.findUnique({ where: { id: data.targetUserId }, select: { name: true } }) : null;
      await tx.auditLog.create({
        data: {
          actorId: me.id,
          action: "NOTE_CREATED",
          entityType: "PlanNote",
          entityId: n.id,
          afterJson: {
            kind: data.kind === "RUECKFRAGE" ? "Rückfrage" : "Hinweis der Disposition",
            slot: data.demandSlotId ? await slotLabel(tx, data.demandSlotId) : null,
            userName: target?.name ?? null,
            text,
          },
        },
      });
      return n;
    });
    return NextResponse.json({ id: note.id }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
