import { connection, NextResponse } from "next/server";
import { ApiError, handleApiError } from "@/lib/api";
import { verifyNapstockToken } from "@/lib/auth";
import { napstockUser, NO_STORE, requireNapstockKey } from "@/lib/integration";

/**
 * Prüft ein Sitzungs-Token der Lager-App (Kopfzeile X-NapStock-Session) und liefert die Person dazu.
 * 401 bei abgelaufenem oder verändertem Token und wenn das Konto inzwischen deaktiviert wurde.
 */
export async function GET(req: Request) {
  // außerhalb von try: beim Vorab-Rendering im Build bricht connection() ab und darf nicht als Fehler behandelt werden
  await connection();
  try {
    requireNapstockKey(req);
    const session = verifyNapstockToken(req.headers.get("x-napstock-session") ?? undefined);
    const user = session ? await napstockUser(session.uid) : null;
    if (!session || !user) throw new ApiError(401, "Sitzung ungültig oder abgelaufen");
    return NextResponse.json({ user, expiresAt: new Date(session.exp).toISOString() }, { headers: NO_STORE });
  } catch (e) {
    return handleApiError(e);
  }
}
