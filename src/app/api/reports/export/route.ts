import { connection } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, requirePermission } from "@/lib/api";
import { buildReport, reportCsv, type ReportPeriod } from "@/lib/reports";

/** CSV-Export der Auswertung inkl. Herkunftsspalte (Recht REPORT_VIEW = REPORTS_VIEW) */
export async function GET(req: Request) {
  await connection();
  try {
    const me = await requirePermission("REPORT_VIEW");
    const sp = new URL(req.url).searchParams;
    const period: ReportPeriod = sp.get("period") === "monat" ? "monat" : "woche";
    const report = await buildReport({ period, locationId: sp.get("location") || null, now: new Date() });
    await db.auditLog.create({
      data: {
        actorId: me.id,
        action: "REPORT_EXPORTED",
        entityType: "Report",
        entityId: `${period}:${report.fromIso}`,
        afterJson: { period, from: report.fromIso, to: report.toIso, location: report.location?.name ?? "alle", rows: report.rows.length, format: "CSV" },
      },
    });
    const name = `auswertung-${period}-${report.fromIso}${report.location ? `-${report.location.name.replace(/\W+/g, "-").toLowerCase()}` : ""}.csv`;
    return new Response(reportCsv(report), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
