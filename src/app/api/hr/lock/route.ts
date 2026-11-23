import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, requireUser } from "@/lib/api";
import { endHrUnlock, hrUnlockedUntil } from "@/lib/auth";

/** „Sofort wieder sperren“: Step-up-Cookie löschen */
export async function POST() {
  try {
    const me = await requireUser();
    const wasOpen = (await hrUnlockedUntil(me.id)) !== null;
    await endHrUnlock();
    if (wasOpen) await db.auditLog.create({ data: { actorId: me.id, action: "HR_LOCKED", entityType: "HrVault", entityId: me.id, afterJson: { reason: "MANUAL" } } });
    return NextResponse.json({ locked: true });
  } catch (e) {
    return handleApiError(e);
  }
}
