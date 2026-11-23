import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, requirePermission } from "@/lib/api";
import { toIsoDay } from "@/lib/plan/params";
import type { VersionListItem } from "@/lib/plan/types";
import { snapshotComment } from "@/lib/plan/versions";

/** Alle veröffentlichten Versionen (neueste zuerst) */
export async function GET() {
  await connection(); // immer zur Anfragezeit ausführen, nie beim Build vorrendern
  try {
    await requirePermission("PLAN_VIEW");
    const rows = await db.planVersion.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ periodStart: "desc" }, { versionMajor: "desc" }, { versionMinor: "desc" }],
      select: {
        id: true,
        periodStart: true,
        label: true,
        publishedAt: true,
        snapshotJson: true,
        publishedBy: { select: { name: true } },
        _count: { select: { assignments: true } },
      },
    });
    const items: VersionListItem[] = rows.map((r) => ({
      id: r.id,
      weekStart: toIsoDay(r.periodStart),
      label: r.label ?? "?",
      publishedAt: r.publishedAt?.toISOString() ?? null,
      publishedBy: r.publishedBy?.name ?? null,
      comment: snapshotComment(r.snapshotJson),
      assignments: r._count.assignments,
    }));
    return NextResponse.json(items);
  } catch (e) {
    return handleApiError(e);
  }
}
