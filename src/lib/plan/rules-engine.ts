import "server-only";
import type { Prisma, ProfessionGroup } from "@prisma/client";
import { PROFESSION_LABELS } from "../permissions";
import { ruleStatus } from "../rules";
import { formatTime } from "../time";

type Tx = Prisma.TransactionClient;

export type SlotForCheck = {
  id: string;
  requiredProfessionGroup: ProfessionGroup;
  requiredQualificationId: string | null;
  requiredQualification: { name: string } | null;
  shiftStart: Date;
  shiftEnd: Date;
  roomSchedule: { date: Date };
};

export type CheckResult = {
  match: "PASST" | "QUALI_FEHLT" | "BERUFSGRUPPE_FALSCH";
  blocks: string[];
  warnings: string[];
  sameDayShifts: string[];
};

/**
 * Prüft Zuweisungen gegen die konfigurierten Regeln.
 * - Nur aktive und geklärte Regeln werden ausgewertet; ungeklärte (Grenzwert fehlt) werden ausdrücklich NICHT geprüft.
 * - Wirkung (sperren/warnen) kommt aus RuleConfig.severity.
 */
export async function checkAssignments(
  tx: Tx,
  slot: SlotForCheck,
  userIds: string[],
  draftId: string | null,
  /** Slots, die bei der Überschneidungsprüfung ignoriert werden (z. B. Quelle beim Umbesetzen) */
  excludeSlotIds: string[] = [],
) {
  const [rules, users, sameDay, absences] = await Promise.all([
    tx.ruleConfig.findMany(),
    tx.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, professionGroup: true, qualifications: { select: { qualificationId: true, validUntil: true } } },
    }),
    draftId
      ? tx.assignment.findMany({
          where: {
            planVersionId: draftId,
            userId: { in: userIds },
            demandSlotId: { notIn: [slot.id, ...excludeSlotIds] },
            demandSlot: { roomSchedule: { date: slot.roomSchedule.date } },
          },
          select: {
            userId: true,
            demandSlot: {
              select: { shiftStart: true, shiftEnd: true, label: true, roomSchedule: { select: { operatingRoom: { select: { name: true } } } } },
            },
          },
        })
      : Promise.resolve([]),
    tx.staffRequest.findMany({
      where: {
        userId: { in: userIds },
        status: "APPROVED",
        planVisibleStatus: { in: ["ABWESEND", "NICHT_VERFUEGBAR"] },
        dateFrom: { lte: slot.roomSchedule.date },
        dateTo: { gte: slot.roomSchedule.date },
      },
      select: { userId: true, planVisibleStatus: true },
    }),
  ]);

  const evaluable = (type: string) => {
    const r = rules.find((x) => x.type === type);
    return r && ruleStatus(r) === "AKTIV" ? r : null;
  };
  const qualRule = evaluable("QUALIFICATION_REQUIRED");
  const overlapRule = evaluable("OVERLAP");

  const result = new Map<string, CheckResult>();
  for (const u of users) {
    const res: CheckResult = { match: "PASST", blocks: [], warnings: [], sameDayShifts: [] };
    const push = (severity: "WARN" | "BLOCK", msg: string) => (severity === "BLOCK" ? res.blocks : res.warnings).push(msg);

    // Berufsgruppe & Qualifikation
    const hasQual =
      !slot.requiredQualificationId ||
      u.qualifications.some(
        (q) => q.qualificationId === slot.requiredQualificationId && (!q.validUntil || q.validUntil >= slot.roomSchedule.date),
      );
    if (u.professionGroup !== slot.requiredProfessionGroup) {
      res.match = "BERUFSGRUPPE_FALSCH";
      if (qualRule) push(qualRule.severity, `Berufsgruppe „${PROFESSION_LABELS[slot.requiredProfessionGroup]}“ erforderlich`);
    } else if (!hasQual) {
      res.match = "QUALI_FEHLT";
      if (qualRule) push(qualRule.severity, `Qualifikation „${slot.requiredQualification?.name ?? "?"}“ fehlt`);
    }

    // Überschneidung am selben Tag (im Entwurf)
    for (const a of sameDay.filter((x) => x.userId === u.id)) {
      const label = `${a.demandSlot.roomSchedule.operatingRoom.name} ${formatTime(a.demandSlot.shiftStart)}–${formatTime(a.demandSlot.shiftEnd)}`;
      res.sameDayShifts.push(label);
      const overlaps = a.demandSlot.shiftStart < slot.shiftEnd && slot.shiftStart < a.demandSlot.shiftEnd;
      if (overlaps && overlapRule) push(overlapRule.severity, `Überschneidung mit ${label}`);
    }

    // Genehmigte Abwesenheit (keine konfigurierbare Regel – nur Hinweis)
    const absent = absences.find((x) => x.userId === u.id);
    if (absent) res.warnings.push(absent.planVisibleStatus === "ABWESEND" ? "Laut genehmigtem Antrag abwesend" : "Laut genehmigtem Antrag nicht verfügbar");

    result.set(u.id, res);
  }

  const unresolvedRules = rules.filter((r) => ruleStatus(r) === "UNGEKLAERT").map((r) => r.name);
  return { result, unresolvedRules };
}
