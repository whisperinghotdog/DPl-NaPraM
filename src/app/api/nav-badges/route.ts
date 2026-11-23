import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { directivesForUserWhere } from "@/lib/staff";

/** Zähler für die Navigation: offene Anträge (Disposition) und ungelesene Dienstanweisungen (eigene) */
export async function GET() {
  await connection();
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ openRequests: 0, unreadDirectives: 0, canDispose: false });
  const [openRequests, unreadDirectives] = await Promise.all([
    hasPermission(me.permissions, "REQUEST_DECIDE") ? db.staffRequest.count({ where: { status: "PENDING", userId: { not: me.id } } }) : Promise.resolve(0),
    db.directive.count({
      where: {
        requiresReceipt: true,
        ...directivesForUserWhere({ professionGroup: me.professionGroup, role: me.role, primaryLocationId: me.primaryLocationId }),
        receipts: { none: { userId: me.id } },
      },
    }),
  ]);
  const canDispose = hasPermission(me.permissions, "REQUEST_DECIDE") || hasPermission(me.permissions, "DIRECTIVE_MANAGE");
  return NextResponse.json({ openRequests, unreadDirectives, canDispose });
}
