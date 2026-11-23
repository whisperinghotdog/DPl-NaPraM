import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, readJson, requirePermission } from "@/lib/api";
import { createRoom } from "@/lib/setup";

export async function POST(req: Request) {
  try {
    const actor = await requirePermission("SETUP_MANAGE");
    const b = await readJson<{ locationId?: string; code?: string; name?: string }>(req);
    const room = await db.$transaction((tx) => createRoom(tx, actor, { locationId: b.locationId ?? "", code: b.code ?? "", name: b.name ?? "" }, "WIZARD"));
    return NextResponse.json({ id: room.id, name: room.name }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
