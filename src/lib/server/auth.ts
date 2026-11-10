import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { makeCtx, type Ctx } from "./context";

export const SESSION_COOKIE = "dpl_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface LoginResult {
  token: string;
  expiresAt: Date;
  role: string;
}

/** Prüft E-Mail + Passwort und legt eine Session an. Liefert null bei falschen Zugangsdaten. */
export async function login(base: PrismaClient, email: string, password: string, now: Date = new Date()): Promise<LoginResult | null> {
  const user = await base.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await base.session.create({
    data: { organizationId: user.organizationId, userId: user.id, tokenHash: hashToken(token), expiresAt },
  });
  return { token, expiresAt, role: user.role };
}

export async function logout(base: PrismaClient, token: string): Promise<void> {
  await base.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

/** Löst ein Session-Token in einen Mandanten-Kontext auf (null = nicht angemeldet/abgelaufen). */
export async function ctxFromToken(base: PrismaClient, token: string | undefined, now: Date = new Date()): Promise<Ctx | null> {
  if (!token) return null;
  const session = await base.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.expiresAt <= now) return null;
  return makeCtx(base, session.user);
}
