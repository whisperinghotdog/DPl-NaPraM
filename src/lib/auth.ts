import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import { connection } from "next/server";

/**
 * Schlanke, zustandslose Session: HttpOnly-Cookie mit signiertem Token "<payload>.<hmac>".
 * Payload: { uid, exp }. Kein Zusatzpaket, keine Session-Tabelle.
 * Schlüssel: Umgebungsvariable SESSION_SECRET, sonst einmalig erzeugte lokale Datei .napram-session-secret.
 */
export const SESSION_COOKIE = "napram-session";
const SESSION_HOURS = 12;

let cachedSecret: Buffer | null = null;
function secret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 32) return (cachedSecret = Buffer.from(fromEnv));
  const file = join(process.cwd(), ".napram-session-secret");
  if (!existsSync(file)) writeFileSync(file, randomBytes(48).toString("hex"), { mode: 0o600 });
  return (cachedSecret = Buffer.from(readFileSync(file, "utf8").trim()));
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function createToken(userId: string, now = Date.now()): string {
  const payload = b64(JSON.stringify({ uid: userId, exp: now + SESSION_HOURS * 3600_000 }));
  return `${payload}.${sign(payload)}`;
}

/** Token für einen eng begrenzten Zweck (z. B. HR-Tresor). Feld k trennt es strikt vom Sitzungs-Token. */
function createScopedToken(userId: string, kind: string, ttlMs: number, now = Date.now()): string {
  const payload = b64(JSON.stringify({ uid: userId, exp: now + ttlMs, k: kind }));
  return `${payload}.${sign(payload)}`;
}

function verifyScopedToken(token: string | undefined, kind: string, now = Date.now()): { uid: string; exp: number } | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const { uid, exp, k } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid?: string; exp?: number; k?: string };
    if (k !== kind || typeof uid !== "string" || typeof exp !== "number" || exp < now) return null;
    return { uid, exp };
  } catch {
    return null;
  }
}

export function verifyToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const { uid, exp, k } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid?: string; exp?: number; k?: unknown };
    // Zweck-Tokens (z. B. HR-Tresor) sind nie als Sitzung gültig
    if (k !== undefined || typeof uid !== "string" || typeof exp !== "number" || exp < now) return null;
    return uid;
  } catch {
    return null;
  }
}

// ───────────── Lager-App (NapStock): Sitzungs-Token für die Schnittstelle ─────────────
export const NAPSTOCK_SESSION_HOURS = 12;

/** Zweck-Token "napstock": gilt nur an der Schnittstelle, nie als Dienstplan-Sitzung (Feld k). */
export function createNapstockToken(userId: string, now = Date.now()): { token: string; expiresAt: number } {
  const ttl = NAPSTOCK_SESSION_HOURS * 3600_000;
  return { token: createScopedToken(userId, "napstock", ttl, now), expiresAt: now + ttl };
}

export function verifyNapstockToken(token: string | undefined, now = Date.now()): { uid: string; exp: number } | null {
  return verifyScopedToken(token, "napstock", now);
}

export async function startSession(userId: string) {
  const store = await cookies();
  // Neue Sitzung → HR-Tresor immer wieder gesperrt
  store.delete(HR_COOKIE);
  store.set(SESSION_COOKIE, createToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.SESSION_SECURE === "1",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(HR_COOKIE);
}

export async function sessionUserId(): Promise<string | null> {
  const store = await cookies();
  // Ablaufprüfung nutzt die aktuelle Uhrzeit → immer zur Anfragezeit, nie im Vorab-Rendering
  await connection();
  return verifyToken(store.get(SESSION_COOKIE)?.value);
}

/** Personenwechsel ohne Passwort – nur für Präsentationen. Mit DEMO_MODE=0 abgeschaltet. */
export function demoSwitchEnabled(): boolean {
  return process.env.DEMO_MODE !== "0";
}

// ───────────── HR-Tresor: Step-up-Cookie (Zweitpasswort) ─────────────
export const HR_COOKIE = "napram-hr";
export const HR_UNLOCK_MINUTES = 10;

export async function startHrUnlock(userId: string): Promise<number> {
  const store = await cookies();
  const now = Date.now();
  store.set(HR_COOKIE, createScopedToken(userId, "hr", HR_UNLOCK_MINUTES * 60_000, now), {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    secure: process.env.SESSION_SECURE === "1",
    maxAge: HR_UNLOCK_MINUTES * 60,
  });
  return now + HR_UNLOCK_MINUTES * 60_000;
}

export async function endHrUnlock() {
  const store = await cookies();
  store.delete(HR_COOKIE);
}

/** Gültige Entsperrung für genau diese Person? Liefert Ablaufzeit (ms) oder null. */
export async function hrUnlockedUntil(userId: string): Promise<number | null> {
  const store = await cookies();
  await connection();
  const t = verifyScopedToken(store.get(HR_COOKIE)?.value, "hr");
  return t && t.uid === userId ? t.exp : null;
}
