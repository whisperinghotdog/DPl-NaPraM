import { connection, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { listTemplates } from "@/lib/plan/templates";
import { formatTime } from "@/lib/time";

export async function GET() {
  await connection(); // immer zur Anfragezeit ausführen, nie beim Build vorrendern
  try {
    await requirePermission("PLAN_VIEW");
    return NextResponse.json(await listTemplates());
  } catch (e) {
    return handleApiError(e);
  }
}

type Body = { roomScheduleId?: string; name?: string };

/** Bestehende Saal-Konfiguration (OP-Zeit + Bedarfe eines Tages) als Vorlage speichern */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const b = await readJson<Body>(req);
    const name = (b.name ?? "").trim();
    if (!b.roomScheduleId) throw new ApiError(400, "roomScheduleId fehlt");
    if (name.length < 3 || name.length > 80) throw new ApiError(400, "Name: 3–80 Zeichen");

    const rs = await db.roomSchedule.findUnique({
      where: { id: b.roomScheduleId },
      select: {
        date: true,
        opStart: true,
        opEnd: true,
        operatingRoomId: true,
        operatingRoom: { select: { name: true } },
        demandSlots: {
          select: { label: true, requiredProfessionGroup: true, requiredQualificationId: true, shiftStart: true, shiftEnd: true },
        },
      },
    });
    if (!rs) throw new ApiError(404, "Saal-Programm nicht gefunden");
    if (rs.demandSlots.length === 0) throw new ApiError(400, "Saal-Programm hat keine Bedarfe");

    // gleiche Bedarfe zusammenfassen (count)
    const grouped = new Map<string, { label: string | null; group: (typeof rs.demandSlots)[number]["requiredProfessionGroup"]; qual: string | null; start: string; end: string; count: number }>();
    for (const s of rs.demandSlots) {
      const start = formatTime(s.shiftStart);
      const end = formatTime(s.shiftEnd);
      const k = [s.label, s.requiredProfessionGroup, s.requiredQualificationId, start, end].join("|");
      const g = grouped.get(k);
      if (g) g.count += 1;
      else grouped.set(k, { label: s.label, group: s.requiredProfessionGroup, qual: s.requiredQualificationId, start, end, count: 1 });
    }
    const weekday = ((rs.date.getUTCDay() + 6) % 7) + 1;

    const tpl = await db.$transaction(async (tx) => {
      const created = await tx.shiftTemplate.create({
        data: {
          name,
          operatingRoomId: rs.operatingRoomId,
          weekday,
          opStartTime: formatTime(rs.opStart),
          opEndTime: formatTime(rs.opEnd),
          demands: {
            create: [...grouped.values()].map((g) => ({
              label: g.label,
              requiredProfessionGroup: g.group,
              requiredQualificationId: g.qual,
              shiftStartTime: g.start,
              shiftEndTime: g.end,
              count: g.count,
            })),
          },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "TEMPLATE_CREATED",
          entityType: "ShiftTemplate",
          entityId: created.id,
          afterJson: {
            name,
            fromRoom: rs.operatingRoom.name,
            opStart: created.opStartTime,
            opEnd: created.opEndTime,
            demands: [...grouped.values()].reduce((n, g) => n + g.count, 0),
          },
        },
      });
      return created;
    });
    return NextResponse.json({ id: tpl.id, name }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return handleApiError(new ApiError(409, "Für diesen Saal und Wochentag gibt es schon eine Vorlage mit diesem Namen"));
    }
    return handleApiError(e);
  }
}
