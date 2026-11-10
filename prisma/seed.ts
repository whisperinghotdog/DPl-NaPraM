import { PrismaClient } from "@prisma/client";
import { todayIso } from "../src/lib/domain/time";
import { DEMO_EMPLOYEES, DEMO_OPERATEURS, DEMO_PASSWORD, seedDemo } from "../src/lib/server/seed";
import { LOCATION_SEEDS, SHIFT_TYPE_SEEDS } from "../src/lib/domain/constants";

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const result = await seedDemo(prisma, todayIso());
    console.log(`Demo-Mandant „NaPraM“ geladen:`);
    console.log(`  ${LOCATION_SEEDS.length} Standorte, ${SHIFT_TYPE_SEEDS.length} Dienst-Typen, ${DEMO_OPERATEURS.length} Operateure, ${DEMO_EMPLOYEES.length} Mitarbeiter`);
    console.log(`Logins (Passwort: ${DEMO_PASSWORD}):`);
    for (const login of result.logins.slice(0, 4)) console.log(`  ${login.role.padEnd(12)} ${login.email}`);
    console.log(`  … sowie <kürzel>@napram.demo für alle weiteren Mitarbeiter`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
