import { NextResponse } from "next/server";
import type { DirectivePriority, ProfessionGroup } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { audienceUserWhere } from "@/lib/staff";

type Body = {
  title?: string;
  body?: string;
  priority?: string;
  targetKind?: "ALL" | "GROUP" | "LOCATION";
  targetGroup?: string;
  targetLocationId?: string;
  requiresReceipt?: boolean;
};

const PRIOS: DirectivePriority[] = ["NORMAL", "HOCH", "DRINGEND"];
const GROUPS: ProfessionGroup[] = ["PFLEGE", "ARZT", "VERWALTUNG"];

/** Neue Dienstanweisung mit Zielgruppe (Alle / Berufsgruppe / Standort) */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("DIRECTIVE_MANAGE");
    const b = await readJson<Body>(req);
    const title = (b.title ?? "").trim();
    const text = (b.body ?? "").trim();
    if (title.length < 3 || title.length > 120) throw new ApiError(400, "Titel: 3–120 Zeichen");
    if (text.length < 3 || text.length > 4000) throw new ApiError(400, "Text: 3–4000 Zeichen");
    const priority = PRIOS.includes(b.priority as DirectivePriority) ? (b.priority as DirectivePriority) : "NORMAL";

    let targetProfessionGroup: ProfessionGroup | null = null;
    let targetLocationId: string | null = null;
    let targetLabel = "Alle";
    if (b.targetKind === "GROUP") {
      if (!GROUPS.includes(b.targetGroup as ProfessionGroup)) throw new ApiError(400, "Berufsgruppe ungültig");
      targetProfessionGroup = b.targetGroup as ProfessionGroup;
      targetLabel = targetProfessionGroup;
    } else if (b.targetKind === "LOCATION") {
      const loc = await db.location.findFirst({ where: { id: b.targetLocationId, isActive: true }, select: { id: true, name: true } });
      if (!loc) throw new ApiError(400, "Standort ungültig");
      targetLocationId = loc.id;
      targetLabel = loc.name;
    }

    const audience = await db.user.count({ where: audienceUserWhere({ targetProfessionGroup, targetRole: null, targetLocationId }) });
    if (audience === 0) throw new ApiError(422, "Zielgruppe enthält keine aktiven Personen");

    const d = await db.$transaction(async (tx) => {
      const created = await tx.directive.create({
        data: {
          title,
          body: text,
          priority,
          targetProfessionGroup,
          targetLocationId,
          requiresReceipt: b.requiresReceipt !== false,
          validFrom: new Date(),
          createdById: actor.id,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "DIRECTIVE_CREATED",
          entityType: "Directive",
          entityId: created.id,
          afterJson: { title, priority, target: targetLabel, audience, requiresReceipt: b.requiresReceipt !== false },
        },
      });
      return created;
    });
    return NextResponse.json({ id: d.id, audience }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
