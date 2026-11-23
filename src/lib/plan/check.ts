import "server-only";
import { db } from "../db";
import { PROFESSION_LABELS } from "../permissions";
import { ruleStatus } from "../rules";
import { addDays, formatTime } from "../time";
import { toIsoDay } from "./params";
import type { CheckIssue, PlanCheck, VersionStatus } from "./types";
import { diffStates, getWeekVersions, stateOfCurrent, stateOfPublished, summarizeDiff } from "./versions";

/**
 * Prüft den aktuellen Stand einer Woche (Entwurf, sonst Veröffentlichung) gegen alle Regeln.
 * Zustände: OK · WARNUNG · SPERRE · UNGEKLÄRT. Ungeklärte Regeln werden nie mit erfundenen Werten ausgewertet.
 */
export async function checkWeek(monday: Date): Promise<PlanCheck> {
  const { draft, published } = await getWeekVersions(db, monday);
  const versionId = draft?.id ?? published?.id ?? null;
  const end = addDays(monday, 7);

  const [rules, slots, absences] = await Promise.all([
    db.ruleConfig.findMany(),
    db.demandSlot.findMany({
      where: { roomSchedule: { date: { gte: monday, lt: end } } },
      orderBy: [{ shiftStart: "asc" }],
      select: {
        id: true,
        label: true,
        requiredProfessionGroup: true,
        requiredQualificationId: true,
        requiredQualification: { select: { name: true } },
        shiftStart: true,
        shiftEnd: true,
        roomSchedule: { select: { date: true, operatingRoom: { select: { name: true } } } },
        assignments: {
          where: { planVersionId: versionId ?? "__none__" },
          select: {
            userId: true,
            user: {
              select: { name: true, professionGroup: true, qualifications: { select: { qualificationId: true, validUntil: true } } },
            },
          },
        },
      },
    }),
    db.staffRequest.findMany({
      where: { status: "APPROVED", planVisibleStatus: { in: ["ABWESEND", "NICHT_VERFUEGBAR"] }, dateFrom: { lt: end }, dateTo: { gte: monday } },
      select: { userId: true, dateFrom: true, dateTo: true, planVisibleStatus: true },
    }),
  ]);

  const evaluable = (type: string) => {
    const r = rules.find((x) => x.type === type);
    return r && ruleStatus(r) === "AKTIV" ? r : null;
  };
  const qualRule = evaluable("QUALIFICATION_REQUIRED");
  const overlapRule = evaluable("OVERLAP");

  const blocks: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];
  const flagged = new Set<string>();
  const add = (severity: "WARN" | "BLOCK", issue: Omit<CheckIssue, "state" | "id">) => {
    const full: CheckIssue = { ...issue, id: `${issue.rule}:${issue.slotId}:${issue.message}`, state: severity === "BLOCK" ? "SPERRE" : "WARNUNG" };
    (severity === "BLOCK" ? blocks : warnings).push(full);
    flagged.add(issue.slotId);
  };

  type Row = (typeof slots)[number];
  const assigned: { slot: Row; userId: string; name: string }[] = [];
  const gaps: PlanCheck["gaps"] = [];

  for (const s of slots) {
    const base = {
      date: toIsoDay(s.roomSchedule.date),
      slotId: s.id,
      room: s.roomSchedule.operatingRoom.name,
      time: `${formatTime(s.shiftStart)}–${formatTime(s.shiftEnd)}`,
    };
    const a = s.assignments[0];
    if (!a) {
      gaps.push({ ...base, demand: s.requiredQualification?.name ?? s.label ?? PROFESSION_LABELS[s.requiredProfessionGroup] });
      continue;
    }
    assigned.push({ slot: s, userId: a.userId, name: a.user.name });

    if (qualRule) {
      if (a.user.professionGroup !== s.requiredProfessionGroup) {
        add(qualRule.severity, {
          ...base,
          rule: qualRule.name,
          person: a.user.name,
          message: `${a.user.name}: Berufsgruppe „${PROFESSION_LABELS[s.requiredProfessionGroup]}“ erforderlich`,
        });
      } else if (
        s.requiredQualificationId &&
        !a.user.qualifications.some((q) => q.qualificationId === s.requiredQualificationId && (!q.validUntil || q.validUntil >= s.roomSchedule.date))
      ) {
        add(qualRule.severity, {
          ...base,
          rule: qualRule.name,
          person: a.user.name,
          message: `${a.user.name}: Qualifikation „${s.requiredQualification?.name}“ fehlt`,
        });
      }
    }

    const absent = absences.find((x) => x.userId === a.userId && x.dateFrom <= s.roomSchedule.date && x.dateTo >= s.roomSchedule.date);
    if (absent) {
      add("WARN", {
        ...base,
        rule: "Genehmigter Antrag (Hinweis, keine Regel)",
        person: a.user.name,
        message: `${a.user.name} ist laut genehmigtem Antrag ${absent.planVisibleStatus === "ABWESEND" ? "abwesend" : "nicht verfügbar"}`,
      });
    }
  }

  if (overlapRule) {
    const byUserDay = new Map<string, typeof assigned>();
    for (const x of assigned) {
      const k = `${x.userId}|${x.slot.roomSchedule.date.toISOString()}`;
      byUserDay.set(k, [...(byUserDay.get(k) ?? []), x]);
    }
    for (const list of byUserDay.values()) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i].slot;
          const b = list[j].slot;
          if (a.shiftStart < b.shiftEnd && b.shiftStart < a.shiftEnd) {
            add(overlapRule.severity, {
              date: toIsoDay(a.roomSchedule.date),
              slotId: b.id,
              room: b.roomSchedule.operatingRoom.name,
              time: `${formatTime(b.shiftStart)}–${formatTime(b.shiftEnd)}`,
              rule: overlapRule.name,
              person: list[i].name,
              message: `${list[i].name}: ${a.roomSchedule.operatingRoom.name} ${formatTime(a.shiftStart)}–${formatTime(a.shiftEnd)} überschneidet sich mit ${b.roomSchedule.operatingRoom.name} ${formatTime(b.shiftStart)}–${formatTime(b.shiftEnd)}`,
            });
          }
        }
      }
    }
  }

  const unresolved = rules
    .filter((r) => ruleStatus(r) === "UNGEKLAERT")
    .map((r) => ({ key: r.key, name: r.name, description: r.description }));

  return {
    weekStart: toIsoDay(monday),
    blocks,
    warnings,
    unresolved,
    gaps,
    okAssignments: assigned.filter((x) => !flagged.has(x.slot.id)).length,
    totalAssignments: assigned.length,
  };
}

/** Entwurf vs. letzte Veröffentlichung: Anzahl unveröffentlichter Änderungen und nächste Versionsnummer */
export async function versionStatus(monday: Date): Promise<VersionStatus> {
  const { draft, published } = await getWeekVersions(db, monday);
  let changes: VersionStatus["changes"] = { total: 0, text: "keine Änderungen", counts: {} };
  if (draft) {
    const prev = published ? await stateOfPublished(db, published) : { slotIds: new Set<string>(), assign: new Map() };
    const cur = await stateOfCurrent(db, monday, draft.id);
    const s = summarizeDiff(diffStates(prev, cur));
    changes = { total: s.total, text: s.text, counts: s.counts };
  }
  const publishedBy = published
    ? await db.planVersion.findUnique({ where: { id: published.id }, select: { publishedBy: { select: { name: true } } } })
    : null;
  const next = published ? `v${published.versionMajor ?? 1}.${(published.versionMinor ?? 0) + 1}` : "v1.0";
  return {
    weekStart: toIsoDay(monday),
    hasDraft: Boolean(draft),
    published: published
      ? {
          id: published.id,
          label: published.label ?? "?",
          publishedAt: published.publishedAt?.toISOString() ?? null,
          publishedBy: publishedBy?.publishedBy?.name ?? null,
        }
      : null,
    changes,
    nextLabel: next,
  };
}
