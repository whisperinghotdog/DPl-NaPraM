import "server-only";
import { NextResponse } from "next/server";
import { getDemoUser, type DemoUser } from "./demo-role";
import { hasPermission, type Permission } from "./permissions";

/** Fachlicher Fehler mit HTTP-Status – wird in Route-Handlern in eine JSON-Antwort übersetzt */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function requireUser(): Promise<DemoUser> {
  const user = await getDemoUser();
  if (!user) throw new ApiError(401, "Nicht angemeldet");
  return user;
}

export async function requirePermission(p: Permission): Promise<DemoUser> {
  const user = await getDemoUser();
  if (!user) throw new ApiError(401, "Nicht angemeldet");
  if (!hasPermission(user.permissions, p)) throw new ApiError(403, `Recht fehlt: ${p}`);
  return user;
}

export function handleApiError(e: unknown) {
  if (e instanceof ApiError) {
    return NextResponse.json({ error: e.message, ...e.details }, { status: e.status });
  }
  const msg = e instanceof Error ? e.message : String(e);
  // Abbrüche durch SQLite-Schutz-Trigger verständlich weitergeben
  const trigger = msg.match(/(Veroeffentlichte|Zuweisungen veroeffentlichter|Dienstende|OP-Ende|append-only|unveraenderlich)[^\n"]*/);
  if (trigger) return NextResponse.json({ error: trigger[0] }, { status: 409 });
  console.error(e);
  return NextResponse.json({ error: "Unerwarteter Fehler" }, { status: 500 });
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "Ungültiger JSON-Body");
  }
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
