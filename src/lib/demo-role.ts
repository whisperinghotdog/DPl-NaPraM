import "server-only";
import { cookies } from "next/headers";
import { db } from "./db";
import { parsePermissions, ROLE_LABELS, type Permission, type RoleKey } from "./permissions";

export const DEMO_ROLE_COOKIE = "napram-demo-role";
export const DEFAULT_DEMO_ROLE: RoleKey = "PFLEGELEITUNG";

export function isRoleKey(value: unknown): value is RoleKey {
  return typeof value === "string" && value in ROLE_LABELS;
}

export type DemoUser = {
  id: string;
  name: string;
  role: RoleKey;
  roleLabel: string;
  permissions: Permission[];
};

/**
 * Demo-Identität: Rolle aus Cookie → erste aktive Person mit dieser Rolle.
 * Ersetzt KEINE Anmeldung (siehe Systemgrenzen).
 */
export async function getDemoUser(): Promise<DemoUser | null> {
  const store = await cookies();
  const raw = store.get(DEMO_ROLE_COOKIE)?.value;
  const role: RoleKey = isRoleKey(raw) ? raw : DEFAULT_DEMO_ROLE;
  const user = await db.user.findFirst({
    where: { role, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, role: true, permissions: true },
  });
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    role,
    roleLabel: ROLE_LABELS[role],
    permissions: parsePermissions(user.permissions),
  };
}
