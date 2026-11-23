import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, readJson, requirePermission } from "@/lib/api";
import { createLocation } from "@/lib/setup";

export async function POST(req: Request) {
  try {
    const actor = await requirePermission("SETUP_MANAGE");
    const b = await readJson<{ code?: string; name?: string; address?: string }>(req);
    const loc = await db.$transaction((tx) => createLocation(tx, actor, { code: b.code ?? "", name: b.name ?? "", address: b.address }, "WIZARD"));
    return NextResponse.json({ id: loc.id, name: loc.name }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
