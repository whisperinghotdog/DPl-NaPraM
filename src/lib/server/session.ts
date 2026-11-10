import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { can, homePathFor, type Permission } from "../domain/rbac";
import { ctxFromToken, SESSION_COOKIE } from "./auth";
import type { Ctx } from "./context";
import { prisma } from "./db";

/** Kontext des angemeldeten Benutzers aus dem Session-Cookie (null = nicht angemeldet). */
export async function getCtx(): Promise<Ctx | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return ctxFromToken(prisma, token);
}

/** Für Seiten: leitet ohne Session zum Login und ohne Berechtigung zur Startseite der Rolle um. */
export async function requirePageCtx(permission: Permission): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (!can(ctx.role, permission)) redirect(homePathFor(ctx.role));
  return ctx;
}
