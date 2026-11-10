import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/lib/server/auth";
import { makeCtx, type Ctx } from "@/lib/server/context";
import { seedOrganization, type SeededOrganization } from "@/lib/server/seed";
import type { Qualification, Role } from "@/lib/domain/constants";

const TEST_DB_DIR = path.resolve(__dirname, "../../prisma/test-dbs");

export interface TestDb {
  prisma: PrismaClient;
  close: () => Promise<void>;
}

/** Frische, migrierte SQLite-Datenbank für eine Testdatei. */
export function createTestDb(): TestDb {
  const file = path.join(TEST_DB_DIR, `${randomUUID()}.db`);
  fs.copyFileSync(path.join(TEST_DB_DIR, "template.db"), file);
  const prisma = new PrismaClient({ datasourceUrl: `file:${file}` });
  return {
    prisma,
    close: async () => {
      await prisma.$disconnect();
      fs.unlinkSync(file);
    },
  };
}

export interface TestOrg extends SeededOrganization {
  admin: Ctx;
  planer: Ctx;
  /** legt Mitarbeiter + Login an und liefert dessen Kontext */
  addEmployee: (kuerzel: string, qualification: Qualification, overrides?: Partial<{ weeklyTargetHours: number; vacationDaysPerYear: number; openingBalanceMinutes: number; accountStart: string }>) => Promise<Ctx & { employeeId: string }>;
}

let counter = 0;

export async function createTestOrg(prisma: PrismaClient, name = "Testpraxis"): Promise<TestOrg> {
  const slug = `org-${++counter}-${randomUUID().slice(0, 8)}`;
  const org = await seedOrganization(prisma, name, slug);
  const passwordHash = hashPassword("geheim123");
  const user = async (role: Role, employeeId: string | null = null) =>
    prisma.user.create({
      data: { organizationId: org.organizationId, email: `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@${slug}.test`, passwordHash, role, employeeId },
    });
  const admin = makeCtx(prisma, await user("ADMIN"));
  const planer = makeCtx(prisma, await user("PLANER"));
  return {
    ...org,
    admin,
    planer,
    addEmployee: async (kuerzel, qualification, overrides = {}) => {
      const employee = await prisma.employee.create({
        data: {
          organizationId: org.organizationId,
          kuerzel,
          name: `Test ${kuerzel}`,
          qualification,
          weeklyTargetHours: 40,
          vacationDaysPerYear: 30,
          openingBalanceMinutes: 0,
          accountStart: "2026-01-05",
          ...overrides,
        },
      });
      const ctx = makeCtx(prisma, await user("MITARBEITER", employee.id));
      return { ...ctx, employeeId: employee.id };
    },
  };
}
