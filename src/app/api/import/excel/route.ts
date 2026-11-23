import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, requirePermission } from "@/lib/api";
import { applyPlan, parseWorkbook, validate, type ParsedFile } from "@/lib/import/excel";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Excel-Import in zwei Stufen:
 *  mode=check  → Dry-Run: parsen + gegen DB prüfen, NICHTS schreiben (nur ein Protokolleintrag „geprüft“)
 *  mode=commit → dieselbe Datei erneut prüfen und nur gültige neue Zeilen transaktional anlegen
 */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("SETUP_MANAGE");
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    const mode = form?.get("mode") === "commit" ? "commit" : "check";
    if (!(file instanceof File)) throw new ApiError(400, "Keine Datei übermittelt");
    if (!/\.xlsx$/i.test(file.name)) throw new ApiError(400, "Bitte eine .xlsx-Datei hochladen");
    if (file.size > MAX_BYTES) throw new ApiError(413, "Datei zu groß (max. 2 MB)");

    let parsed: ParsedFile;
    try {
      parsed = await parseWorkbook(Buffer.from(await file.arrayBuffer()));
    } catch {
      throw new ApiError(400, "Datei konnte nicht als Excel-Arbeitsmappe (.xlsx) gelesen werden");
    }
    if (Object.values(parsed.sheets).every((s) => s === null)) {
      throw new ApiError(400, "Keines der Tabellenblätter „Standorte_Saele“, „Personal“, „Bedarfe“ gefunden – bitte die Vorlage verwenden");
    }
    const now = new Date();
    const meta = { fileName: file.name, sha256: parsed.sha256.slice(0, 16) };

    if (mode === "check") {
      const { report } = await db.$transaction((tx) => validate(tx, parsed, actor, now));
      await db.auditLog.create({ data: { actorId: actor.id, action: "IMPORT_CHECKED", entityType: "Import", entityId: meta.sha256, afterJson: { ...meta, ...report.summary } } });
      return NextResponse.json({ mode, report, fileName: file.name });
    }

    const out = await db.$transaction(
      async (tx) => {
        // Erneut gegen den aktuellen DB-Stand prüfen – geschrieben wird nur, was jetzt noch gültig und neu ist
        const { report, plan } = await validate(tx, parsed, actor, now);
        if (report.summary.willImport === 0) throw new ApiError(409, "Keine gültigen neuen Zeilen – nichts zu übernehmen");
        const result = await applyPlan(tx, plan, actor);
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "IMPORT_COMMITTED",
            entityType: "Import",
            entityId: meta.sha256,
            afterJson: { ...meta, neu: report.summary.willImport, uebersprungen: report.summary.vorhanden, warnungen: report.summary.warnungen, fehler: report.summary.fehler, angelegt: result.created },
          },
        });
        return { report, result };
      },
      { timeout: 30_000 },
    );
    return NextResponse.json({ mode, fileName: file.name, ...out });
  } catch (e) {
    return handleApiError(e);
  }
}
