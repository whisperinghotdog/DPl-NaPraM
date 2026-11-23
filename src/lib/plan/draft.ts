import "server-only";
import type { Prisma } from "@prisma/client";
import { addDays, mondayOf } from "../time";

type Tx = Prisma.TransactionClient;

/**
 * Liefert den Entwurf der Woche. Existiert keiner, wird er aus der letzten Veröffentlichung
 * (inkl. Kopie der Zuweisungen) angelegt – oder leer, falls noch nie veröffentlicht wurde.
 */
export async function ensureDraft(tx: Tx, day: Date, actorId: string) {
  const monday = mondayOf(day);
  const existing = await tx.planVersion.findFirst({
    where: { periodStart: monday, status: "DRAFT" },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return existing;

  const published = await tx.planVersion.findFirst({
    where: { periodStart: monday, status: "PUBLISHED" },
    orderBy: [{ versionMajor: "desc" }, { versionMinor: "desc" }],
  });
  const draft = await tx.planVersion.create({
    data: {
      periodStart: monday,
      periodEnd: addDays(monday, 4),
      status: "DRAFT",
      basedOnId: published?.id ?? null,
      createdById: actorId,
    },
  });
  let copied = 0;
  if (published) {
    const src = await tx.assignment.findMany({
      where: { planVersionId: published.id },
      select: { demandSlotId: true, userId: true, note: true },
    });
    if (src.length) {
      await tx.assignment.createMany({
        data: src.map((a) => ({ ...a, planVersionId: draft.id, assignedById: actorId })),
      });
      copied = src.length;
    }
  }
  await tx.auditLog.create({
    data: {
      actorId,
      action: "DRAFT_CREATED",
      entityType: "PlanVersion",
      entityId: draft.id,
      afterJson: { basedOn: published?.label ?? null, copiedAssignments: copied },
    },
  });
  return draft;
}
