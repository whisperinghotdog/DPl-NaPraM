import "server-only";
import { cache } from "react";
import { db } from "./db";
import { sessionUserId } from "./auth";
import {
  parsePermissions,
  ROLE_LABELS,
  type Permission,
  type RoleKey,
} from "./permissions";

export type DemoUser = {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  roleLabel: string;
  professionGroup: "PFLEGE" | "ARZT" | "VERWALTUNG";
  primaryLocationId: string | null;
  permissions: Permission[];
};

/**
 * Aktuell angemeldete Person aus dem Session-Cookie (seit Sprint 4 echte Anmeldung).
 * Der Name `getDemoUser` bleibt für bestehende Aufrufer erhalten.
 */
export const getCurrentUser = cache(
  async function getCurrentUser(): Promise<DemoUser | null> {
    const uid = await sessionUserId();
    if (!uid) return null;
    const user = await db.user.findFirst({
      where: { id: uid, isActive: true },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        professionGroup: true,
        primaryLocationId: true,
        permissions: true,
      },
    });
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      roleLabel: ROLE_LABELS[user.role],
      professionGroup: user.professionGroup,
      primaryLocationId: user.primaryLocationId,
      permissions: parsePermissions(user.permissions),
    };
  },
);

export const getDemoUser = getCurrentUser;
