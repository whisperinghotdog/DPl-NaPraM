import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Unscoped-Client: nur für Login/Session-Auflösung und Seeds verwenden. */
export const prisma: PrismaClient = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

const WHERE_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "upsert",
]);

type Args = Record<string, unknown>;

/**
 * Erzwingt die Mandanten-Trennung: Jede Query wird auf die organization_id gefiltert,
 * jeder Insert bekommt die organization_id des Mandanten – unabhängig davon, was der Aufrufer übergibt.
 */
export function scopeArgs(model: string, operation: string, rawArgs: unknown, organizationId: string): Args {
  const args: Args = { ...((rawArgs ?? {}) as Args) };
  const key = model === "Organization" ? "id" : "organizationId";
  if (WHERE_OPERATIONS.has(operation)) {
    args.where = { ...((args.where ?? {}) as Args), [key]: organizationId };
  }
  if (operation === "create" || operation === "upsert") {
    const field = operation === "create" ? "data" : "create";
    args[field] = { ...((args[field] ?? {}) as Args), [key]: organizationId };
  }
  if (operation === "createMany" || operation === "createManyAndReturn") {
    const data = args.data;
    args.data = Array.isArray(data)
      ? data.map((row: Args) => ({ ...row, [key]: organizationId }))
      : { ...((data ?? {}) as Args), [key]: organizationId };
  }
  return args;
}

export function tenantDb(organizationId: string, base: PrismaClient = prisma) {
  return base.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          return query(scopeArgs(model, operation, args, organizationId) as typeof args);
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof tenantDb>;
