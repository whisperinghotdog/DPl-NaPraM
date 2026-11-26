import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api";
import { NO_STORE, requireNapstockKey } from "@/lib/integration";
import { isIsoDate, parseDay, toIsoDay } from "@/lib/plan/params";
import { loadPublishedSlots } from "@/lib/published-plan";
import { berlinToday } from "@/lib/time";

type Shift = { userId: string; name: string; room: string; demand: string; shiftStart: string; shiftEnd: string };

/**
 * Einteilung eines Tages (Standard: heute, Europe/Berlin) – wer arbeitet an welchem Standort.
 * Quelle ist ausschließlich die zuletzt veröffentlichte Planversion der Woche, nie der Entwurf.
 * Ohne Veröffentlichung: published = null und leere Listen (kein Rückgriff auf den Entwurf).
 */
export async function GET(req: Request) {
  // außerhalb von try: beim Vorab-Rendering im Build bricht connection() ab und darf nicht als Fehler behandelt werden
  await connection();
  try {
    requireNapstockKey(req);
    const param = new URL(req.url).searchParams.get("date");
    if (param !== null && !isIsoDate(param)) throw new ApiError(400, "Parameter date muss ein Datum im Format JJJJ-MM-TT sein");
    const day = param ? parseDay(param) : berlinToday();

    const [{ slots, weeks }, locations] = await Promise.all([
      loadPublishedSlots(day, day),
      db.location.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }),
    ]);
    const byLocation = new Map<string, Shift[]>();
    for (const s of slots) {
      if (!s.assignee) continue;
      const list = byLocation.get(s.locationId) ?? [];
      list.push({
        userId: s.assignee.id,
        name: s.assignee.name,
        room: s.roomName,
        demand: s.demand,
        shiftStart: s.shiftStart.toISOString(),
        shiftEnd: s.shiftEnd.toISOString(),
      });
      byLocation.set(s.locationId, list);
    }
    const week = weeks[0];
    return NextResponse.json(
      {
        date: toIsoDay(day),
        published: week?.label ? { label: week.label, publishedAt: week.publishedAt } : null,
        locations: locations.map((l) => ({ ...l, shifts: byLocation.get(l.id) ?? [] })),
      },
      { headers: NO_STORE },
    );
  } catch (e) {
    return handleApiError(e);
  }
}
