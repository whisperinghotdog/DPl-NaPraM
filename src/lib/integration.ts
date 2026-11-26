import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { ApiError } from "./api";
import { db } from "./db";

/**
 * Schnittstelle für die Lager-App (NapStock) – Server-zu-Server.
 * Jede Anfrage trägt den gemeinsamen Schlüssel aus NAPSTOCK_API_KEY als "Authorization: Bearer <Schlüssel>".
 * Ohne gesetzten Schlüssel ist die Schnittstelle abgeschaltet (503) – es gibt bewusst keinen Standardwert.
 */
export const NAPSTOCK_KEY_MIN_LENGTH = 32;
export const NO_STORE = { "Cache-Control": "no-store" } as const;

const digest = (v: string) => createHash("sha256").update(v).digest();

export function requireNapstockKey(req: Request): void {
  const key = process.env.NAPSTOCK_API_KEY;
  if (!key || key.length < NAPSTOCK_KEY_MIN_LENGTH) {
    throw new ApiError(503, `Schnittstelle nicht eingerichtet: NAPSTOCK_API_KEY fehlt oder ist kürzer als ${NAPSTOCK_KEY_MIN_LENGTH} Zeichen`);
  }
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  // Vergleich über Hashes: gleiche Länge, keine Rückschlüsse über die Laufzeit
  if (!given || !timingSafeEqual(digest(given), digest(key))) throw new ApiError(401, "Schnittstellen-Schlüssel fehlt oder ist falsch");
}

/** Was die Lager-App über eine Person erfährt – ohne E-Mail, Rechte und HR-Daten */
export type NapstockUser = {
  id: string;
  name: string;
  professionGroup: "PFLEGE" | "ARZT" | "VERWALTUNG";
  role: string;
  primaryLocationCode: string | null;
};

const USER_SELECT = { id: true, name: true, professionGroup: true, role: true, primaryLocation: { select: { code: true } } } as const;

type UserRow = { id: string; name: string; professionGroup: NapstockUser["professionGroup"]; role: string; primaryLocation: { code: string } | null };

const toNapstockUser = (u: UserRow): NapstockUser => ({
  id: u.id,
  name: u.name,
  professionGroup: u.professionGroup,
  role: u.role,
  primaryLocationCode: u.primaryLocation?.code ?? null,
});

export async function napstockStaff(): Promise<NapstockUser[]> {
  const rows = await db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: USER_SELECT });
  return rows.map(toNapstockUser);
}

export async function napstockUser(id: string): Promise<NapstockUser | null> {
  const row = await db.user.findFirst({ where: { id, isActive: true }, select: USER_SELECT });
  return row ? toNapstockUser(row) : null;
}

// ───────────── Anmelde-Bremse (im Arbeitsspeicher, je Server-Prozess) ─────────────
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 10 * 60_000;
const failures = new Map<string, { count: number; first: number }>();

/** Wirft 429, wenn für diese E-Mail im Zeitfenster zu viele Fehlversuche vorliegen */
export function assertLoginAllowed(email: string, now = Date.now()): void {
  const f = failures.get(email);
  if (!f) return;
  if (now - f.first > LOGIN_WINDOW_MS) {
    failures.delete(email);
    return;
  }
  if (f.count >= LOGIN_MAX_FAILURES) {
    const retryAfter = Math.ceil((f.first + LOGIN_WINDOW_MS - now) / 1000);
    throw new ApiError(429, "Zu viele Fehlversuche. Bitte später erneut anmelden.", { retryAfterSeconds: retryAfter });
  }
}

export function noteLoginFailure(email: string, now = Date.now()): void {
  const f = failures.get(email);
  if (!f || now - f.first > LOGIN_WINDOW_MS) failures.set(email, { count: 1, first: now });
  else f.count += 1;
  // Speicher begrenzen: abgelaufene Einträge entfernen
  if (failures.size > 5000) for (const [k, v] of failures) if (now - v.first > LOGIN_WINDOW_MS) failures.delete(k);
}

export function clearLoginFailures(email: string): void {
  failures.delete(email);
}
