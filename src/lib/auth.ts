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

export function verifyToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const { uid, exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid?: string; exp?: number };
    if (typeof uid !== "string" || typeof exp !== "number" || exp < now) return null;
    return uid;
  } catch {
    return null;
  }
}

export async function startSession(userId: string) {
  const store = await cookies();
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
