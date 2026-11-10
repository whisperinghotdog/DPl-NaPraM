/** Rollen & Rechte: Admin (Vollzugriff), Planer (Matrix & Freigaben), Mitarbeiter (eigener Plan & Anträge). */
import type { Role } from "./constants";

export const PERMISSIONS = [
  "org:manage",
  "employees:manage",
  "employees:read",
  "plan:read",
  "plan:write",
  "plan:publish",
  "templates:manage",
  "requests:decide",
  "self:read",
  "self:request",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  PLANER: ["employees:read", "plan:read", "plan:write", "plan:publish", "templates:manage", "requests:decide", "self:read", "self:request"],
  MITARBEITER: ["self:read", "self:request"],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export class ForbiddenError extends Error {
  constructor(permission: Permission) {
    super(`Keine Berechtigung: ${permission}`);
    this.name = "ForbiddenError";
  }
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Nicht angemeldet");
    this.name = "UnauthorizedError";
  }
}

export function assertCan(role: Role, permission: Permission): void {
  if (!can(role, permission)) throw new ForbiddenError(permission);
}

/** Startseite je Rolle */
export function homePathFor(role: Role): string {
  return role === "MITARBEITER" ? "/me" : "/plan";
}
