import { connection } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, requirePermission } from "@/lib/api";
import { buildWorkbook } from "@/lib/import/excel";
import { toIsoDay } from "@/lib/plan/params";

/** Leere Vorlage (?kind=leer) oder Beispiel-Datei mit Testfällen (?kind=beispiel) */
export async function GET(req: Request) {
  await connection();
  try {
    await requirePermission("SETUP_MANAGE");
    const kind = new URL(req.url).searchParams.get("kind") === "beispiel" ? "beispiel" : "leer";
    const now = new Date();
    const buf = await db.$transaction((tx) => buildWorkbook(kind, tx, now));
    const name = kind === "beispiel" ? `napram-import-beispiel-${toIsoDay(now)}.xlsx` : "napram-import-vorlage.xlsx";
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
