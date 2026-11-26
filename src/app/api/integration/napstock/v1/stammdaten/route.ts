import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api";
import { napstockStaff, NO_STORE, requireNapstockKey } from "@/lib/integration";

/** Stammdaten für die Lager-App: aktive Standorte und aktive Mitarbeitende (ohne E-Mail, Rechte und HR-Daten) */
export async function GET(req: Request) {
  // außerhalb von try: beim Vorab-Rendering im Build bricht connection() ab und darf nicht als Fehler behandelt werden
  await connection();
  try {
    requireNapstockKey(req);
    const [locations, staff] = await Promise.all([
      db.location.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }),
      napstockStaff(),
    ]);
    return NextResponse.json({ generatedAt: new Date().toISOString(), locations, staff }, { headers: NO_STORE });
  } catch (e) {
    return handleApiError(e);
  }
}
