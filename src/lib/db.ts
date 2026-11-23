import { PrismaClient } from "@prisma/client";

/**
 * Gemeinsamer Prisma-Client für Planung und UI.
 * Sensible Felder sind global ausgeblendet (omit) und müssen bewusst angefordert werden:
 * - User.passwordHash, User.hrSecondPasswordHash
 * - StaffRequest.reasonSensitive
 * SensitiveEmployeeData ist eine eigene Tabelle und wird nie automatisch mitgeladen.
 */
function createClient() {
  return new PrismaClient({
    omit: {
      user: { passwordHash: true, hrSecondPasswordHash: true },
      staffRequest: { reasonSensitive: true },
    },
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
