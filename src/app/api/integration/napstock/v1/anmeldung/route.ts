import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { createNapstockToken } from "@/lib/auth";
import { assertLoginAllowed, clearLoginFailures, napstockUser, NO_STORE, noteLoginFailure, requireNapstockKey } from "@/lib/integration";
import { verifyPassword } from "@/lib/password";

type Body = { email?: unknown; password?: unknown };

/**
 * Anmeldung in der Lager-App mit dem Dienstplan-Konto.
 * Prüft E-Mail und Passwort gegen die User-Tabelle und gibt ein Sitzungs-Token für die Lager-App zurück.
 * Das Token gilt nur an dieser Schnittstelle (Zweck "napstock"), nicht als Dienstplan-Sitzung.
 */
export async function POST(req: Request) {
  try {
    requireNapstockKey(req);
    const b = await readJson<Body>(req);
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    const password = typeof b.password === "string" ? b.password : "";
    if (!email || !password) throw new ApiError(400, "E-Mail und Passwort sind erforderlich");
    assertLoginAllowed(email);

    const user = await db.user.findUnique({ where: { email }, select: { id: true, isActive: true, passwordHash: true } });
    // Gleiche Meldung für unbekannte E-Mail, inaktives Konto und falsches Passwort
    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      noteLoginFailure(email);
      throw new ApiError(401, "E-Mail oder Passwort ist falsch");
    }
    clearLoginFailures(email);
    const { token, expiresAt } = createNapstockToken(user.id);
    await db.auditLog.create({ data: { actorId: user.id, action: "LOGIN", entityType: "User", entityId: user.id, afterJson: { method: "NAPSTOCK" } } });
    return NextResponse.json({ token, expiresAt: new Date(expiresAt).toISOString(), user: await napstockUser(user.id) }, { headers: NO_STORE });
  } catch (e) {
    return handleApiError(e);
  }
}
