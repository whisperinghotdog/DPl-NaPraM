import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, requirePermission, ApiError } from "@/lib/api";
import { checkAssignments } from "@/lib/plan/rules-engine";
import type { Candidate, CandidatesResponse } from "@/lib/plan/types";
import { formatDay, formatTime, mondayOf } from "@/lib/time";

const MATCH_ORDER = { PASST: 0, QUALI_FEHLT: 1, BERUFSGRUPPE_FALSCH: 2 } as const;

export async function GET(_req: Request, ctx: RouteContext<"/api/demand-slots/[id]/candidates">) {
  try {
    await requirePermission("PLAN_VIEW");
    const { id } = await ctx.params;
    const slot = await db.demandSlot.findUnique({
      where: { id },
      select: {
        id: true,
        label: true,
        requiredProfessionGroup: true,
        requiredQualificationId: true,
        requiredQualification: { select: { name: true } },
        shiftStart: true,
        shiftEnd: true,
        roomSchedule: { select: { date: true, operatingRoom: { select: { name: true } } } },
      },
    });
    if (!slot) throw new ApiError(404, "Bedarf nicht gefunden");

    // Prüfbasis: Entwurf der Woche, sonst die letzte Veröffentlichung (aus ihr würde der Entwurf entstehen)
    const weekVersions = await db.planVersion.findMany({
      where: { periodStart: mondayOf(slot.roomSchedule.date) },
      orderBy: [{ createdAt: "desc" }],
      select: { id: true, status: true, versionMajor: true, versionMinor: true },
    });
    const draft = weekVersions.find((v) => v.status === "DRAFT");
    const published = weekVersions
      .filter((v) => v.status === "PUBLISHED")
      .sort((a, b) => (b.versionMajor ?? 0) - (a.versionMajor ?? 0) || (b.versionMinor ?? 0) - (a.versionMinor ?? 0))[0];
    const baseVersionId = draft?.id ?? published?.id ?? null;
    const users = await db.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, professionGroup: true, qualifications: { select: { qualification: { select: { name: true } } } } },
    });
    const { result, unresolvedRules } = await db.$transaction((tx) =>
      checkAssignments(tx, slot, users.map((u) => u.id), baseVersionId),
    );

    const candidates: Candidate[] = users.map((u) => {
      const r = result.get(u.id)!;
      return {
        userId: u.id,
        name: u.name,
        group: u.professionGroup,
        qualifications: u.qualifications.map((q) => q.qualification.name),
        match: r.match,
        blocks: r.blocks,
        warnings: r.warnings,
        sameDayShifts: r.sameDayShifts,
      };
    });
    candidates.sort(
      (a, b) =>
        MATCH_ORDER[a.match] - MATCH_ORDER[b.match] ||
        a.blocks.length - b.blocks.length ||
        a.warnings.length - b.warnings.length ||
        a.name.localeCompare(b.name, "de"),
    );

    const body: CandidatesResponse = {
      slot: {
        id: slot.id,
        label: slot.label ?? "",
        room: slot.roomSchedule.operatingRoom.name,
        date: formatDay(slot.roomSchedule.date, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }),
        time: `${formatTime(slot.shiftStart)}–${formatTime(slot.shiftEnd)}`,
        requiredGroup: slot.requiredProfessionGroup,
        qualification: slot.requiredQualification?.name ?? null,
      },
      candidates,
      unresolvedRules,
    };
    return NextResponse.json(body);
  } catch (e) {
    return handleApiError(e);
  }
}
