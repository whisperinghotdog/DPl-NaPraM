import "server-only";
import type { Prisma } from "@prisma/client";
import { formatTime } from "../time";
import { toIsoDay } from "./params";

/** Kurze, lesbare Slot-Beschreibung fürs AuditLog, z. B. "OP 3 · 2026-11-24 · 07:15–14:45" */
export async function slotLabel(tx: Prisma.TransactionClient, slotId: string): Promise<string> {
  const s = await tx.demandSlot.findUnique({
    where: { id: slotId },
    select: { shiftStart: true, shiftEnd: true, roomSchedule: { select: { date: true, operatingRoom: { select: { name: true } } } } },
  });
  if (!s) return slotId;
  return `${s.roomSchedule.operatingRoom.name} · ${toIsoDay(s.roomSchedule.date)} · ${formatTime(s.shiftStart)}–${formatTime(s.shiftEnd)}`;
}
