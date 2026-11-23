/**
 * Leer-Start für den Echtbetrieb – ohne Demo-Daten.
 * Aufruf über `npm run db:init-empty` (löscht prisma/dev.db, legt Schema + 18 Schutz-Trigger an, führt dieses Skript aus).
 *
 * Legt ausschließlich an:
 *  - 1 Admin-Konto „Praxis-Administration“ (admin@praxis.local / start1234, HR-Zweitpasswort tresor1234) mit allen Rechten
 *  - 4 Regeln (Qualifikation = Sperre, Überschneidung = Warnung, Ruhezeit & Höchstarbeitszeit = ungeklärt)
 *  - Systemgrenzen (identisch mit dem Demo-Stand)
 *  - 4 Basis-Qualifikationen als Auswahlhilfe
 *  - Markierung „Echtbetrieb“ (Demo-Modus aus) + Protokolleintrag
 * Explizit 0 Standorte, Säle, weitere Personen, Dienstpläne, Vorlagen, Anträge, Stempel.
 *
 * Sicherheitsnetz: Enthält die Datenbank bereits Daten, bricht das Skript ab, statt etwas zu löschen
 * (AuditLog und Rohstempel sind per Trigger append-only – geleert wird nur durch Neuanlage der DB-Datei).
 */
import { execSync } from "node:child_process";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { PERMISSIONS, type Permission } from "../src/lib/permissions";
import { PRODUCTIVE_MARKER } from "../src/lib/system-marker";
import { RULES, TRANSPARENCY } from "./system-data";

const prisma = new PrismaClient();

const ADMIN = {
  name: "Praxis-Administration",
  email: "admin@praxis.local",
  password: "start1234",
  hrSecondPassword: "tresor1234",
};

/** Auswahlhilfe – MFA bewusst ohne feste Berufsgruppe (im Datenmodell gibt es nur Pflege / Ärztlicher Dienst / Verwaltung) */
const BASE_QUALIFICATIONS = [
  { code: "ANAESTH_PFLEGE", name: "Anästhesiepflege", professionGroup: "PFLEGE" },
  { code: "OP_PFLEGE", name: "OP-Pflege", professionGroup: "PFLEGE" },
  { code: "FA_ANAESTH", name: "Facharzt Anästhesie", professionGroup: "ARZT" },
  { code: "MFA", name: "MFA (Medizinische Fachangestellte)", professionGroup: null },
] as const;

const EXPECTED_TRIGGERS = 18;

async function triggerCount(): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger'");
  return Number(rows[0]?.n ?? 0);
}

async function main() {
  // 1) Nur auf leerer Datenbank arbeiten
  const counts = {
    Personen: await prisma.user.count(),
    Standorte: await prisma.location.count(),
    Protokolleinträge: await prisma.auditLog.count(),
    Rohstempel: await prisma.rawClockEvent.count(),
  };
  const filled = Object.entries(counts).filter(([, n]) => n > 0);
  if (filled.length) {
    console.error(`✘ Datenbank ist nicht leer (${filled.map(([k, n]) => `${n} ${k}`).join(", ")}).`);
    console.error("  Bitte `npm run db:init-empty` verwenden – das legt die Datenbank-Datei neu an.");
    process.exit(1);
  }

  // 2) Schutz-Trigger sicherstellen
  if ((await triggerCount()) < EXPECTED_TRIGGERS) execSync("npx tsx scripts/apply-guards.ts", { cwd: join(__dirname, ".."), stdio: "inherit" });
  const triggers = await triggerCount();
  if (triggers !== EXPECTED_TRIGGERS) throw new Error(`Erwartet ${EXPECTED_TRIGGERS} Schutz-Trigger, gefunden ${triggers}`);

  // 3) Basisdaten
  for (const r of RULES) await prisma.ruleConfig.create({ data: { ...r, thresholdValue: null } });
  for (const t of TRANSPARENCY) await prisma.systemTransparencyItem.create({ data: { ...t } });
  for (const q of BASE_QUALIFICATIONS) await prisma.qualification.create({ data: { ...q } });

  // 4) Genau ein Admin-Konto mit allen Rechten
  const allPermissions = Object.keys(PERMISSIONS) as Permission[];
  const admin = await prisma.user.create({
    data: {
      name: ADMIN.name,
      email: ADMIN.email,
      passwordHash: hashPassword(ADMIN.password),
      hrSecondPasswordHash: hashPassword(ADMIN.hrSecondPassword),
      role: "VERWALTUNG",
      professionGroup: "VERWALTUNG",
      permissions: allPermissions,
    },
    select: { id: true },
  });

  // 5) Echtbetrieb markieren (Demo-Modus aus) und protokollieren – ohne Passwörter
  await prisma.auditLog.create({ data: { ...PRODUCTIVE_MARKER, afterJson: { note: "Leer-Start (npm run db:init-empty) – Demo-Funktionen deaktiviert" } } });
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: "SYSTEM_INITIALIZED_EMPTY",
      entityType: "System",
      entityId: "init-empty",
      afterJson: { admin: ADMIN.email, permissions: allPermissions.length, rules: RULES.length, transparency: TRANSPARENCY.length, qualifications: BASE_QUALIFICATIONS.length },
    },
  });

  const [loc, room, users, sched, tpl, req, clock] = await Promise.all([
    prisma.location.count(),
    prisma.operatingRoom.count(),
    prisma.user.count(),
    prisma.roomSchedule.count(),
    prisma.shiftTemplate.count(),
    prisma.staffRequest.count(),
    prisma.rawClockEvent.count(),
  ]);
  console.log(`✔ ${triggers} Schutz-Trigger aktiv`);
  console.log(`✔ Basisdaten: ${RULES.length} Regeln (2 ungeklärt), ${TRANSPARENCY.length} Systemgrenzen, ${BASE_QUALIFICATIONS.length} Qualifikationen`);
  console.log(`✔ Demo-Daten: ${loc} Standorte, ${room} Säle, ${users - 1} weitere Personen, ${sched} Saalprogramme, ${tpl} Vorlagen, ${req} Anträge, ${clock} Stempel`);
  console.log(`✔ Admin: ${ADMIN.email} / ${ADMIN.password} (HR-Zweitpasswort: ${ADMIN.hrSecondPassword}) – alle ${allPermissions.length} Rechte`);
  console.log("  Demo-Modus ist aus (kein Personenwechsel ohne Passwort). Weiter mit „Einrichtung & Import“.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
