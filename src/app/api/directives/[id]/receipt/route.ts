import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, requireUser } from "@/lib/api";
import { directivesForUserWhere } from "@/lib/staff";

/** „Gelesen & verstanden“ – Lesebestätigung mit exaktem Zeitstempel (einmalig je Person) */
export async function POST(_req: Request, ctx: RouteContext<"/api/directives/[id]/receipt">) {
  try {
    const me = await requireUser();
    const { id } = await ctx.params;
    const d = await db.directive.findFirst({
      where: { id, ...directivesForUserWhere({ professionGroup: me.professionGroup, role: me.role, primaryLocationId: me.primaryLocationId }) },
      select: { id: true, title: true },
    });
    if (!d) throw new ApiError(404, "Dienstanweisung nicht gefunden oder nicht an dich gerichtet");

    const existing = await db.directiveReceipt.findUnique({ where: { directiveId_userId: { directiveId: d.id, userId: me.id } } });
    if (existing) return NextResponse.json({ readAt: existing.readAt.toISOString(), alreadyConfirmed: true });

    const receipt = await db.$transaction(async (tx) => {
      const r = await tx.directiveReceipt.create({ data: { directiveId: d.id, userId: me.id } });
      await tx.auditLog.create({
        data: {
          actorId: me.id,
          action: "DIRECTIVE_ACKNOWLEDGED",
          entityType: "DirectiveReceipt",
          entityId: r.id,
          afterJson: { title: d.title, userName: me.name, readAt: r.readAt.toISOString() },
        },
      });
      return r;
    });
    return NextResponse.json({ readAt: receipt.readAt.toISOString(), alreadyConfirmed: false }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
