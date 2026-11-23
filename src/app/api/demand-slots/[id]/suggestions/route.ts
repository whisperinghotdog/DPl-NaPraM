import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, requirePermission } from "@/lib/api";
import { PROFESSION_LABELS } from "@/lib/permissions";
import { checkAssignments } from "@/lib/plan/rules-engine";
import type { Suggestion, SuggestionsResponse } from "@/lib/plan/types";
import { getWeekVersions } from "@/lib/plan/versions";
import { addDays, mondayOf } from "@/lib/time";

/**
 * Bis zu 3 Besetzungsvorschläge mit nachvollziehbarer Begründung.
 * Reihenfolge: keine Sperre → passende Qualifikation → keine Warnung → geringste Wochenauslastung → Stammstandort → Name.
 * Es wird nichts geschätzt, was nicht in den Daten steht.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/demand-slots/[id]/suggestions">) {
  try {
    await requirePermission("PLAN_VIEW");
    const { id } = await ctx.params;
    const slot = await db.demandSlot.findUnique({
      where: { id },
      select: {
        id: true,
        requiredProfessionGroup: true,
        requiredQualificationId: true,
        requiredQualification: { select: { name: true } },
        shiftStart: true,
        shiftEnd: true,
        roomSchedule: { select: { date: true, operatingRoom: { select: { locationId: true, location: { select: { name: true } } } } } },
      },
    });
    if (!slot) throw new ApiError(404, "Bedarf nicht gefunden");

    const monday = mondayOf(slot.roomSchedule.date);
    const { draft, published } = await getWeekVersions(db, monday);
    const versionId = draft?.id ?? published?.id ?? null;

    const [users, weekAssignments, programDays] = await Promise.all([
      db.user.findMany({
        where: { isActive: true, professionGroup: slot.requiredProfessionGroup },
        select: { id: true, name: true, primaryLocationId: true },
      }),
      versionId
        ? db.assignment.findMany({
            where: { planVersionId: versionId },
            select: { userId: true, demandSlotId: true, demandSlot: { select: { roomSchedule: { select: { date: true } } } } },
          })
        : Promise.resolve([]),
      db.roomSchedule.findMany({
        where: { date: { gte: monday, lt: addDays(monday, 7) } },
        distinct: ["date"],
        select: { date: true },
      }),
    ]);

    const { result, unresolvedRules } = await db.$transaction((tx) =>
      checkAssignments(tx, slot, users.map((u) => u.id), versionId),
    );

    const daysWithProgram = programDays.length;
    const load = new Map<string, Set<string>>();
    for (const a of weekAssignments) {
      if (a.demandSlotId === slot.id) continue;
      const set = load.get(a.userId) ?? new Set<string>();
      set.add(a.demandSlot.roomSchedule.date.toISOString());
      load.set(a.userId, set);
    }

    const eligible = users
      .map((u) => ({ u, r: result.get(u.id)!, days: load.get(u.id)?.size ?? 0 }))
      .filter((x) => x.r.blocks.length === 0 && x.r.match === "PASST");
    const minLoad = Math.min(...eligible.map((x) => x.days));

    eligible.sort(
      (a, b) =>
        a.r.warnings.length - b.r.warnings.length ||
        a.days - b.days ||
        Number(b.u.primaryLocationId === slot.roomSchedule.operatingRoom.locationId) -
          Number(a.u.primaryLocationId === slot.roomSchedule.operatingRoom.locationId) ||
        a.u.name.localeCompare(b.u.name, "de"),
    );

    const suggestions: Suggestion[] = eligible.slice(0, 3).map((x, i) => {
      const reasons: string[] = [];
      reasons.push(
        slot.requiredQualification
          ? `Passende Berufsgruppe & Qualifikation (${slot.requiredQualification.name})`
          : `Passende Berufsgruppe (${PROFESSION_LABELS[slot.requiredProfessionGroup]})`,
      );
      if (x.r.sameDayShifts.length === 0) reasons.push("Kein Zeitkonflikt an diesem Tag");
      else if (x.r.warnings.length === 0) reasons.push(`Am selben Tag ohne Überschneidung: ${x.r.sameDayShifts.join(", ")}`);
      reasons.push(
        `${x.days === minLoad ? "Niedrigste Wochenauslastung im passenden Team" : "Wochenauslastung"} (${x.days} von ${daysWithProgram} Tagen verplant)`,
      );
      if (x.u.primaryLocationId === slot.roomSchedule.operatingRoom.locationId) {
        reasons.push(`Stammstandort: ${slot.roomSchedule.operatingRoom.location.name}`);
      }
      if (unresolvedRules.length) {
        reasons.push(`Hinweis: ${unresolvedRules.join(" & ")} ungeklärt (kein Grenzwert hinterlegt – nicht geprüft)`);
      }
      return { userId: x.u.id, name: x.u.name, score: 3 - i, reasons, warnings: x.r.warnings };
    });

    const body: SuggestionsResponse = {
      slotId: slot.id,
      suggestions,
      note:
        suggestions.length === 0
          ? "Keine passende Person ohne Sperre gefunden."
          : suggestions.length < 3
            ? `Nur ${suggestions.length} passende Person(en) ohne Sperre.`
            : null,
    };
    return NextResponse.json(body);
  } catch (e) {
    return handleApiError(e);
  }
}
