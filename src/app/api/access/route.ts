import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/demo-role";

/** Aktuelle Rechte der angemeldeten Person (für Proxy-Statuscode und Navigation) */
export async function GET() {
  await connection();
  const me = await getCurrentUser();
  return NextResponse.json({ permissions: me?.permissions ?? null }, { headers: { "Cache-Control": "no-store" } });
}
