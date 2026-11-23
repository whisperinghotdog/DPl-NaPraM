import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { HR_UNLOCK_MINUTES, startHrUnlock } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";

const MAX_FAILS = 5;
const WINDOW_MIN = 10;

/**
 * Step-up: Zweitpasswort prüfen → kurzlebiges HttpOnly-Cookie (10 Min.).
 * AuditLog protokolliert Erfolg und Fehlversuche – niemals das eingegebene Passwort.
 */
export async function POST(req: Request) {
  try {
    const me = await requirePermission("HR_SENSITIVE_VIEW");
    const { password } = await readJson<{ password?: string }>(req);
    if (typeof password !== "string" || !password) throw new ApiError(400, "Zweitpasswort fehlt");

    const since = new Date(Date.now() - WINDOW_MIN * 60_000);
    const fails = await db.auditLog.count({ where: { actorId: me.id, action: "HR_UNLOCK_FAILED", createdAt: { gte: since } } });
    if (fails >= MAX_FAILS) {
      await db.auditLog.create({ data: { actorId: me.id, action: "HR_UNLOCK_BLOCKED", entityType: "HrVault", entityId: me.id, afterJson: { failsInWindow: fails, windowMinutes: WINDOW_MIN } } });
      throw new ApiError(429, `Zu viele Fehlversuche – bitte ${WINDOW_MIN} Minuten warten.`);
    }

    // Hash bewusst explizit selektiert (global per omit ausgeblendet)
    const u = await db.user.findUnique({ where: { id: me.id }, select: { hrSecondPasswordHash: true } });
    const ok = verifyPassword(password, u?.hrSecondPasswordHash);
    if (!ok) {
      await db.auditLog.create({
        data: {
          actorId: me.id,
          action: "HR_UNLOCK_FAILED",
          entityType: "HrVault",
          entityId: me.id,
          afterJson: { reason: u?.hrSecondPasswordHash ? "WRONG_PASSWORD" : "NO_SECOND_PASSWORD", attempt: fails + 1, maxAttempts: MAX_FAILS },
        },
      });
      throw new ApiError(
        403,
        u?.hrSecondPasswordHash ? `Zweitpasswort falsch (Versuch ${fails + 1} von ${MAX_FAILS}).` : "Für diese Person ist kein Zweitpasswort hinterlegt.",
      );
    }
    const until = await startHrUnlock(me.id);
    await db.auditLog.create({ data: { actorId: me.id, action: "HR_UNLOCK_SUCCESS", entityType: "HrVault", entityId: me.id, afterJson: { validMinutes: HR_UNLOCK_MINUTES } } });
    return NextResponse.json({ until: new Date(until).toISOString() });
  } catch (e) {
    return handleApiError(e);
  }
}
