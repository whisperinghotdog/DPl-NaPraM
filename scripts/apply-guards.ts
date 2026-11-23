/**
 * Wendet prisma/db-guards.sql (SQLite-Trigger für Fachregeln) idempotent an.
 * Aufruf: npm run db:guards  (läuft automatisch in npm run db:setup)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const sql = readFileSync(join(__dirname, "..", "prisma", "db-guards.sql"), "utf8");
  const statements = sql
    .split(/^-- ;;\s*$/m)
    .map((s) =>
      s
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }
  const triggers = await prisma.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name",
  );
  console.log(`✔ ${triggers.length} Schutz-Trigger aktiv`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
