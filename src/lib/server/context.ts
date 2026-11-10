import type { PrismaClient } from "@prisma/client";
import { isRole, type Role } from "../domain/constants";
import { assertCan, type Permission } from "../domain/rbac";
import { tenantDb, type TenantDb } from "./db";

/** Request-Kontext: wer handelt, für welchen Mandanten, mit welchem (mandanten-gescopten) DB-Client. */
export interface Ctx {
  organizationId: string;
  userId: string;
  role: Role;
  employeeId: string | null;
  db: TenantDb;
}

export interface CtxUser {
  id: string;
  organizationId: string;
  role: string;
  employeeId: string | null;
}

export function makeCtx(base: PrismaClient, user: CtxUser): Ctx {
  if (!isRole(user.role)) throw new Error(`Unbekannte Rolle: ${user.role}`);
  return {
    organizationId: user.organizationId,
    userId: user.id,
    role: user.role,
    employeeId: user.employeeId,
    db: tenantDb(user.organizationId, base),
  };
}

export function requirePermission(ctx: Ctx, permission: Permission): void {
  assertCan(ctx.role, permission);
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Mitarbeiter-ID des angemeldeten Benutzers – Pflicht für Self-Service-Funktionen. */
export function requireEmployeeId(ctx: Ctx): string {
  if (!ctx.employeeId) throw new ValidationError("Diesem Benutzer ist kein Mitarbeiter zugeordnet");
  return ctx.employeeId;
}
