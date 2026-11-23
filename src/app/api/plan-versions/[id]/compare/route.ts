import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, requirePermission } from "@/lib/api";
import type { CompareResponse } from "@/lib/plan/types";
import {
  describeSlots,
  DIFF_LABELS,
  diffStates,
  getWeekVersions,
  stateOfCurrent,
  stateOfPublished,
  summarizeDiff,
  type VersionRef,
} from "@/lib/plan/versions";

const SELECT = {
  id: true,
  status: true,
  label: true,
  versionMajor: true,
  versionMinor: true,
  publishedAt: true,
  snapshotJson: true,
  periodStart: true,
} as const;

/**
 * Read-only-Inhalt einer veröffentlichten Version und Vergleich mit
 * ?with=current (aktueller Stand der Woche, Standard) oder ?with=<andere Versions-ID>.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/plan-versions/[id]/compare">) {
  try {
    await requirePermission("PLAN_VIEW");
    const { id } = await ctx.params;
    const withParam = new URL(req.url).searchParams.get("with") ?? "current";

    const base = await db.planVersion.findUnique({ where: { id }, select: SELECT });
    if (!base || base.status !== "PUBLISHED") throw new ApiError(404, "Veröffentlichte Version nicht gefunden");
    const baseState = await stateOfPublished(db, base as VersionRef);

    let againstLabel: string;
    let againstId: string | null = null;
    let otherState;
    const snapshots: unknown[] = [base.snapshotJson];
    if (withParam === "current") {
      const { draft, published } = await getWeekVersions(db, base.periodStart);
      const versionId = draft?.id ?? published?.id ?? null;
      otherState = await stateOfCurrent(db, base.periodStart, versionId);
      againstLabel = draft ? "Aktueller Entwurf" : `Aktueller Stand (${published?.label ?? "–"})`;
    } else {
      const other = await db.planVersion.findUnique({ where: { id: withParam }, select: SELECT });
      if (!other || other.status !== "PUBLISHED") throw new ApiError(404, "Vergleichsversion nicht gefunden");
      if (other.periodStart.getTime() !== base.periodStart.getTime()) throw new ApiError(400, "Versionen gehören zu verschiedenen Wochen");
      otherState = await stateOfPublished(db, other as VersionRef);
      againstLabel = other.label ?? "?";
      againstId = other.id;
      snapshots.push(other.snapshotJson);
    }

    const diff = diffStates(baseState, otherState);
    const ids = [...new Set([...baseState.slotIds, ...otherState.slotIds])];
    const info = await describeSlots(db, ids, snapshots);
    const sortKey = (slotId: string) => `${info.get(slotId)?.date ?? ""}|${info.get(slotId)?.room ?? ""}|${info.get(slotId)?.startIso ?? ""}`;

    const body: CompareResponse = {
      base: { id: base.id, label: base.label ?? "?" },
      against: { id: againstId, label: againstLabel },
      summary: summarizeDiff(diff).text,
      rows: diff
        .sort((a, b) => sortKey(a.slotId).localeCompare(sortKey(b.slotId)))
        .map((d) => {
          const i = info.get(d.slotId);
          return {
            slotId: d.slotId,
            date: i?.date ?? "",
            room: i?.room ?? "?",
            demand: i?.demand ?? "",
            time: i?.time ?? "",
            kind: DIFF_LABELS[d.kind][0],
            before: d.before,
            after: d.after,
          };
        }),
      entries: [...baseState.slotIds]
        .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
        .map((slotId) => {
          const i = info.get(slotId);
          return {
            slotId,
            date: i?.date ?? "",
            room: i?.room ?? "?",
            demand: i?.demand ?? "",
            time: i?.time ?? "",
            person: baseState.assign.get(slotId)?.userName ?? null,
          };
        }),
    };
    return NextResponse.json(body);
  } catch (e) {
    return handleApiError(e);
  }
}
