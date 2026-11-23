import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { addDays, mondayOf } from "../time";

type Client = Prisma.TransactionClient | typeof db;

/**
 * Letzte veröffentlichte Version je Woche ab `fromMonday` (Entwürfe werden NIE berücksichtigt).
 * Grundlage für alles, was Mitarbeitende sehen oder beantragen dürfen.
 */
export async function latestPublishedByWeek(c: Client, fromMonday: Date, weeks: number) {
  const versions = await c.planVersion.findMany({
    where: { status: "PUBLISHED", periodStart: { gte: fromMonday, lt: addDays(fromMonday, weeks * 7) } },
    orderBy: [{ periodStart: "asc" }, { versionMajor: "desc" }, { versionMinor: "desc" }],
    select: { id: true, periodStart: true, label: true, publishedAt: true },
  });
  const byWeek = new Map<number, (typeof versions)[number]>();
  for (const v of versions) if (!byWeek.has(v.periodStart.getTime())) byWeek.set(v.periodStart.getTime(), v);
  return [...byWeek.values()];
}

/** Gehört dieser Bedarf laut aktuell veröffentlichter Version der Person? */
export async function publishedAssignmentOf(c: Client, demandSlotId: string, userId: string) {
  const slot = await c.demandSlot.findUnique({ where: { id: demandSlotId }, select: { roomSchedule: { select: { date: true } } } });
  if (!slot) return null;
  const [v] = await latestPublishedByWeek(c, mondayOf(slot.roomSchedule.date), 1);
  if (!v) return null;
  const a = await c.assignment.findFirst({ where: { planVersionId: v.id, demandSlotId, userId }, select: { id: true } });
  return a ? { assignmentId: a.id, version: v, date: slot.roomSchedule.date } : null;
}
