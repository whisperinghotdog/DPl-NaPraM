import "server-only";
import type { Prisma, ProfessionGroup } from "@prisma/client";
import { PROFESSION_LABELS } from "../permissions";
import { berlinDateTime, formatTime } from "../time";
import { toIsoDay } from "./params";

type Tx = Prisma.TransactionClient;

export type DemandInput = {
  group: ProfessionGroup;
  qualificationId: string | null;
  qualificationName: string | null;
  shiftStart: string; // HH:MM
  shiftEnd: string;
  label?: string | null;
};

/**
 * Saal-Programm (OP-Zeit) eines Tages anlegen bzw. OP-Zeit anpassen und Bedarfe hinzufügen.
 * Schreibt für jede Änderung einen AuditLog-Eintrag. `source` landet im Audit (z. B. "TEMPLATE").
 */
export async function upsertProgram(
  tx: Tx,
  args: {
    actorId: string;
    roomId: string;
    roomName: string;
    day: Date;
    opStart: string;
    opEnd: string;
    demands: DemandInput[];
    source?: string;
    /** Bei true wird ein vorhandenes Programm nicht angefasst (Rückgabe skipped) */
    skipIfExists?: boolean;
  },
) {
  const { actorId, roomId, roomName, day, demands, source } = args;
  const opStart = berlinDateTime(day, args.opStart);
  const opEnd = berlinDateTime(day, args.opEnd);

  const existing = await tx.roomSchedule.findUnique({ where: { operatingRoomId_date: { operatingRoomId: roomId, date: day } } });
  if (existing && args.skipIfExists) return { scheduleId: existing.id, slotIds: [] as string[], updatedExisting: false, skipped: true };

  let scheduleId: string;
  if (existing) {
    scheduleId = existing.id;
    if (existing.opStart.getTime() !== opStart.getTime() || existing.opEnd.getTime() !== opEnd.getTime()) {
      await tx.roomSchedule.update({ where: { id: existing.id }, data: { opStart, opEnd } });
      await tx.auditLog.create({
        data: {
          actorId,
          action: "ROOM_SCHEDULE_UPDATED",
          entityType: "RoomSchedule",
          entityId: existing.id,
          beforeJson: { room: roomName, date: toIsoDay(day), opStart: formatTime(existing.opStart), opEnd: formatTime(existing.opEnd) },
          afterJson: { room: roomName, date: toIsoDay(day), opStart: args.opStart, opEnd: args.opEnd, source: source ?? null },
        },
      });
    }
  } else {
    const rs = await tx.roomSchedule.create({ data: { date: day, operatingRoomId: roomId, opStart, opEnd } });
    scheduleId = rs.id;
    await tx.auditLog.create({
      data: {
        actorId,
        action: "ROOM_SCHEDULE_CREATED",
        entityType: "RoomSchedule",
        entityId: rs.id,
        afterJson: { room: roomName, date: toIsoDay(day), opStart: args.opStart, opEnd: args.opEnd, source: source ?? null },
      },
    });
  }

  const slotIds: string[] = [];
  for (const d of demands) {
    const created = await tx.demandSlot.create({
      data: {
        roomScheduleId: scheduleId,
        label: d.label?.trim() || d.qualificationName || PROFESSION_LABELS[d.group],
        requiredProfessionGroup: d.group,
        requiredQualificationId: d.qualificationId,
        shiftStart: berlinDateTime(day, d.shiftStart),
        shiftEnd: berlinDateTime(day, d.shiftEnd),
      },
    });
    slotIds.push(created.id);
    await tx.auditLog.create({
      data: {
        actorId,
        action: "DEMAND_SLOT_CREATED",
        entityType: "DemandSlot",
        entityId: created.id,
        afterJson: {
          room: roomName,
          date: toIsoDay(day),
          group: d.group,
          qualification: d.qualificationName,
          shiftStart: d.shiftStart,
          shiftEnd: d.shiftEnd,
          source: source ?? null,
        },
      },
    });
  }
  return { scheduleId, slotIds, updatedExisting: Boolean(existing), skipped: false };
}
