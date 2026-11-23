import { NextResponse } from "next/server";
import type { ProfessionGroup } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { createPerson, parseGroup, parseRole } from "@/lib/setup";

type Body = { name?: string; email?: string; role?: string; professionGroup?: string; primaryLocationId?: string; qualificationIds?: string[] };

export async function POST(req: Request) {
  try {
    const actor = await requirePermission("SETUP_MANAGE");
    const b = await readJson<Body>(req);
    const role = parseRole(b.role);
    if (!role) throw new ApiError(400, "Rolle ungültig");
    const group = b.professionGroup ? parseGroup(b.professionGroup) : null;
    if (b.professionGroup && !group) throw new ApiError(400, "Berufsgruppe ungültig");
    const u = await db.$transaction((tx) =>
      createPerson(
        tx,
        actor,
        { name: b.name ?? "", email: b.email ?? "", role, professionGroup: group as ProfessionGroup | null, primaryLocationId: b.primaryLocationId || null, qualificationIds: Array.isArray(b.qualificationIds) ? b.qualificationIds : [] },
        "WIZARD",
      ),
    );
    return NextResponse.json({ id: u.id, name: u.name, email: u.email, initialPassword: u.initialPassword }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
