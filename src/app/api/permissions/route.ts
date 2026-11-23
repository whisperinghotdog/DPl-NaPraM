import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { ADMIN_PERMISSION, PERMISSIONS, ROLE_DEFAULT_PERMISSIONS, parsePermissions, sortPermissions, type Permission } from "@/lib/permissions";

type Body = { userId?: string; permission?: string; enabled?: boolean; reset?: boolean };

/**
 * Einzelnes Recht an-/abschalten oder auf die Rollenvorlage zurücksetzen.
 * Wirkt sofort (Rechte werden bei jeder Anfrage aus der DB gelesen) und wird im AuditLog protokolliert.
 * Schutzregel: Das Verwaltungsrecht (STAFF_MANAGE) bleibt immer bei mindestens einer aktiven Person.
 */
export async function POST(req: Request) {
  try {
    const me = await requirePermission("STAFF_MANAGE");
    const b = await readJson<Body>(req);
    if (!b.userId) throw new ApiError(400, "userId fehlt");
    if (!b.reset && (!b.permission || !(b.permission in PERMISSIONS) || typeof b.enabled !== "boolean")) {
      throw new ApiError(400, "permission (gültiger Schlüssel) und enabled (true/false) erforderlich");
    }

    const result = await db.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: b.userId }, select: { id: true, name: true, role: true, permissions: true } });
      if (!target) throw new ApiError(404, "Person nicht gefunden");
      const before = sortPermissions(parsePermissions(target.permissions));
      let after: Permission[];
      if (b.reset) after = sortPermissions(ROLE_DEFAULT_PERMISSIONS[target.role]);
      else {
        const set = new Set<string>(before);
        if (b.enabled) set.add(b.permission!);
        else set.delete(b.permission!);
        after = sortPermissions(set);
      }
      if (after.join() === before.join()) return { permissions: after, changed: false };

      if (before.includes(ADMIN_PERMISSION) && !after.includes(ADMIN_PERMISSION)) {
        const others = await tx.user.findMany({ where: { isActive: true, id: { not: target.id } }, select: { permissions: true } });
        const otherAdmins = others.filter((u) => parsePermissions(u.permissions).includes(ADMIN_PERMISSION)).length;
        if (otherAdmins === 0) {
          throw new ApiError(
            409,
            target.id === me.id
              ? "Schutzregel: Sie können sich das Verwaltungsrecht „Rechte & Personal verwalten“ nicht selbst entziehen – es gibt keine andere Person mit diesem Recht."
              : "Schutzregel: Diese Person ist die letzte mit „Rechte & Personal verwalten“. Vergeben Sie das Recht zuerst an eine weitere Person.",
          );
        }
      }

      await tx.user.update({ where: { id: target.id }, data: { permissions: after } });
      await tx.auditLog.create({
        data: {
          actorId: me.id,
          action: b.reset ? "PERMISSIONS_RESET" : b.enabled ? "PERMISSION_GRANTED" : "PERMISSION_REVOKED",
          entityType: "User",
          entityId: target.id,
          beforeJson: { permissions: before },
          afterJson: { permissions: after, ...(b.reset ? { role: target.role } : { permission: b.permission }), person: target.name },
        },
      });
      return { permissions: after, changed: true };
    });
    return NextResponse.json(result);
  } catch (e) {
    return handleApiError(e);
  }
}
