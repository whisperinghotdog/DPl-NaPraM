import "server-only";
import type { Prisma } from "@prisma/client";
import { formatDay, formatTime } from "../time";
import { toIsoDay } from "./params";

/**
 * Kurze, lesbare Slot-Beschreibung.
 * "audit" (Standard, maschinenlesbar): "OP 3 · 2026-11-24 · 07:15–14:45" · "display" (Oberfläche): "OP 3 · Di., 24.11. · 07:15–14:45"
 */
export async function slotLabel(tx: Prisma.TransactionClient, slotId: string, style: "audit" | "display" = "audit"): Promise<string> {
  const s = await tx.demandSlot.findUnique({
    where: { id: slotId },
    select: { shiftStart: true, shiftEnd: true, roomSchedule: { select: { date: true, operatingRoom: { select: { name: true } } } } },
  });
  if (!s) return slotId;
  const day = style === "display" ? formatDay(s.roomSchedule.date) : toIsoDay(s.roomSchedule.date);
  return `${s.roomSchedule.operatingRoom.name} · ${day} · ${formatTime(s.shiftStart)}–${formatTime(s.shiftEnd)}`;
}
