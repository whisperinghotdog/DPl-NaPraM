import { NextResponse } from "next/server";
import { listNotifications, markNotificationsRead } from "@/lib/server/notifications";
import { getCtx } from "@/lib/server/session";

/** GET /api/notifications – In-App-Benachrichtigungen des angemeldeten Benutzers (Polling-Endpunkt). */
export async function GET(): Promise<NextResponse> {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
  return NextResponse.json(await listNotifications(ctx), { headers: { "Cache-Control": "no-store" } });
}

/** POST /api/notifications – markiert alle Benachrichtigungen als gelesen. */
export async function POST(): Promise<NextResponse> {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
  return NextResponse.json({ marked: await markNotificationsRead(ctx) });
}
