"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { endSession, sessionUserId, startSession } from "@/lib/auth";
import { demoModeActive } from "@/lib/system-mode";
import { verifyPassword } from "@/lib/password";

export type LoginState = { error: string | null; email: string };

/** Startseite je Rolle: Mitarbeitende → Mein Bereich, Planung/Leitung → Dienstplan */
function homeFor(role: string): string {
  return role === "PFLEGEKRAFT" || role === "ARZT" ? "/mein-bereich" : role === "VERWALTUNG" ? "/" : "/dienstplan";
}

function safeNext(next: unknown): string | null {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : null;
}

/** Anmeldung mit E-Mail & Passwort gegen die User-Tabelle */
export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Bitte E-Mail und Passwort eingeben.", email };

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, role: true, isActive: true, passwordHash: true },
  });
  // Gleiche Meldung für unbekannte E-Mail und falsches Passwort
  if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
    return { error: "E-Mail oder Passwort ist falsch.", email };
  }
  await startSession(user.id);
  await db.auditLog.create({ data: { actorId: user.id, action: "LOGIN", entityType: "User", entityId: user.id, afterJson: { method: "PASSWORD" } } });
  redirect(safeNext(form.get("next")) ?? homeFor(user.role));
}

export async function logout() {
  const uid = await sessionUserId();
  if (uid) await db.auditLog.create({ data: { actorId: uid, action: "LOGOUT", entityType: "User", entityId: uid } });
  await endSession();
  redirect("/login");
}

/** Demo-Wechsler: meldet tatsächlich als gewählte Person an (ohne Passwort, nur bei DEMO_MODE ≠ 0) */
export async function switchUser(userId: string) {
  if (!(await demoModeActive())) throw new Error("Personenwechsel ist deaktiviert (Echtbetrieb oder DEMO_MODE=0)");
  const target = await db.user.findFirst({ where: { id: userId, isActive: true }, select: { id: true, name: true } });
  if (!target) throw new Error("Person nicht gefunden");
  const before = await sessionUserId();
  await startSession(target.id);
  await db.auditLog.create({
    data: {
      actorId: target.id,
      action: "DEMO_USER_SWITCH",
      entityType: "User",
      entityId: target.id,
      beforeJson: before ? { userId: before } : undefined,
      afterJson: { userName: target.name, method: "DEMO_SWITCH" },
    },
  });
}
