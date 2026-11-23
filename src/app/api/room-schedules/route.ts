import { NextResponse } from "next/server";
import type { ProfessionGroup } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, HHMM, readJson, requirePermission } from "@/lib/api";
import { PROFESSION_LABELS } from "@/lib/permissions";
import { isIsoDate, parseDay } from "@/lib/plan/params";
import { ensureDraft } from "@/lib/plan/draft";
import { berlinDateTime, formatTime } from "@/lib/time";

type SlotInput = { group?: string; qualificationId?: string | null; shiftStart?: string; shiftEnd?: string; label?: string };
type Body = { roomId?: string; date?: string; opStart?: string; opEnd?: string; slots?: SlotInput[] };

const GROUPS: ProfessionGroup[] = ["PFLEGE", "ARZT"];

/**
 * Saal-Programm (OP-Zeit) für einen Tag anlegen bzw. anpassen und Bedarfe hinzufügen.
 * Existiert für Saal+Tag schon ein Programm, wird die OP-Zeit aktualisiert und die Bedarfe werden ergänzt.
 */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const b = await readJson<Body>(req);

    if (!b.roomId) throw new ApiError(400, "Saal fehlt");
    if (!isIsoDate(b.date)) throw new ApiError(400, "Datum ungültig");
    if (!b.opStart || !b.opEnd || !HHMM.test(b.opStart) || !HHMM.test(b.opEnd)) throw new ApiError(400, "OP-Zeit ungültig (HH:MM)");
    if (b.opEnd <= b.opStart) throw new ApiError(400, "OP-Ende muss nach OP-Beginn liegen");
    const slots = b.slots ?? [];
    if (slots.length > 12) throw new ApiError(400, "Maximal 12 Bedarfe auf einmal");

    const quals = await db.qualification.findMany({ select: { id: true, name: true, professionGroup: true } });
    slots.forEach((s, i) => {
      const n = i + 1;
      if (!GROUPS.includes(s.group as ProfessionGroup)) throw new ApiError(400, `Bedarf ${n}: Berufsgruppe ungültig`);
      if (!s.shiftStart || !s.shiftEnd || !HHMM.test(s.shiftStart) || !HHMM.test(s.shiftEnd)) {
        throw new ApiError(400, `Bedarf ${n}: Dienstzeit ungültig (HH:MM)`);
      }
      if (s.shiftEnd <= s.shiftStart) throw new ApiError(400, `Bedarf ${n}: Dienstende muss nach Dienstbeginn liegen`);
      if (s.qualificationId) {
        const q = quals.find((x) => x.id === s.qualificationId);
        if (!q) throw new ApiError(400, `Bedarf ${n}: Qualifikation unbekannt`);
        if (q.professionGroup && q.professionGroup !== s.group) {
          throw new ApiError(400, `Bedarf ${n}: „${q.name}“ passt nicht zur Berufsgruppe ${PROFESSION_LABELS[s.group as ProfessionGroup]}`);
        }
      }
    });

    const room = await db.operatingRoom.findFirst({ where: { id: b.roomId, isActive: true }, select: { id: true, name: true } });
    if (!room) throw new ApiError(404, "Saal nicht gefunden");

    const day = parseDay(b.date);
    const opStart = berlinDateTime(day, b.opStart);
    const opEnd = berlinDateTime(day, b.opEnd);

    const out = await db.$transaction(async (tx) => {
      await ensureDraft(tx, day, actor.id);

      const existing = await tx.roomSchedule.findUnique({
        where: { operatingRoomId_date: { operatingRoomId: room.id, date: day } },
      });
      let scheduleId: string;
      if (existing) {
        scheduleId = existing.id;
        if (existing.opStart.getTime() !== opStart.getTime() || existing.opEnd.getTime() !== opEnd.getTime()) {
          await tx.roomSchedule.update({ where: { id: existing.id }, data: { opStart, opEnd } });
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: "ROOM_SCHEDULE_UPDATED",
              entityType: "RoomSchedule",
              entityId: existing.id,
              beforeJson: { opStart: formatTime(existing.opStart), opEnd: formatTime(existing.opEnd) },
              afterJson: { opStart: b.opStart, opEnd: b.opEnd },
            },
          });
        }
      } else {
        const rs = await tx.roomSchedule.create({ data: { date: day, operatingRoomId: room.id, opStart, opEnd } });
        scheduleId = rs.id;
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "ROOM_SCHEDULE_CREATED",
            entityType: "RoomSchedule",
            entityId: rs.id,
            afterJson: { room: room.name, date: b.date, opStart: b.opStart, opEnd: b.opEnd },
          },
        });
      }

      const slotIds: string[] = [];
      for (const s of slots) {
        const group = s.group as ProfessionGroup;
        const qual = quals.find((q) => q.id === s.qualificationId);
        const created = await tx.demandSlot.create({
          data: {
            roomScheduleId: scheduleId,
            label: s.label?.trim() || qual?.name || PROFESSION_LABELS[group],
            requiredProfessionGroup: group,
            requiredQualificationId: qual?.id ?? null,
            shiftStart: berlinDateTime(day, s.shiftStart!),
            shiftEnd: berlinDateTime(day, s.shiftEnd!),
          },
        });
        slotIds.push(created.id);
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "DEMAND_SLOT_CREATED",
            entityType: "DemandSlot",
            entityId: created.id,
            afterJson: {
              roomScheduleId: scheduleId,
              group,
              qualification: qual?.name ?? null,
              shiftStart: s.shiftStart,
              shiftEnd: s.shiftEnd,
            },
          },
        });
      }
      return { scheduleId, slotIds, updatedExisting: Boolean(existing) };
    });

    return NextResponse.json(out, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
