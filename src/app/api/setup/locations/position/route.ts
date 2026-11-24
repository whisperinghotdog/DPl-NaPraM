import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";

/** Pin eines Standorts auf der Standortkarte setzen (Prozent der Kartenfläche) */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("SETUP_MANAGE");
    const b = await readJson<{ id?: string; mapX?: number; mapY?: number }>(req);
    const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
    if (!b.id || !ok(b.mapX) || !ok(b.mapY)) throw new ApiError(400, "Ungültige Position – erwartet werden Werte zwischen 0 und 100.");
    const before = await db.location.findUnique({ where: { id: b.id }, select: { id: true, mapX: true, mapY: true } });
    if (!before) throw new ApiError(404, "Standort nicht gefunden");
    const mapX = Math.round(b.mapX * 10) / 10;
    const mapY = Math.round(b.mapY * 10) / 10;
    await db.$transaction([
      db.location.update({ where: { id: b.id }, data: { mapX, mapY } }),
      db.auditLog.create({
        data: {
          actorId: actor.id,
          action: "LOCATION_MAP_MOVED",
          entityType: "Location",
          entityId: b.id,
          beforeJson: { mapX: before.mapX, mapY: before.mapY },
          afterJson: { mapX, mapY },
        },
      }),
    ]);
    return NextResponse.json({ id: b.id, mapX, mapY });
  } catch (e) {
    return handleApiError(e);
  }
}
