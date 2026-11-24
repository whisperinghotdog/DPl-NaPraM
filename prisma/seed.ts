/**
 * Idempotentes Seed-Script – praxisnahe Demo-Daten für die laufende Woche.
 *
 * - Stammdaten (Standorte, Säle, Qualifikationen, Personal, Regeln, Vorlagen, Transparenz) werden per upsert gepflegt.
 *   Lokal geänderte Regel-Grenzwerte und Transparenz-Status werden NICHT überschrieben.
 * - Wochendaten (Saalpläne, Bedarfe, Versionen, Stempel …) werden nur angelegt, wenn für die Woche noch nichts existiert.
 *   AuditLog und Rohstempel sind append-only – deshalb "anlegen wenn fehlt" statt "löschen und neu".
 * - Kompletter Neustart: npm run db:reset
 */
import { PrismaClient, type ProfessionGroup, type UserRole } from "@prisma/client";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { ROLE_DEFAULT_PERMISSIONS, type Permission } from "../src/lib/permissions";
import { addDays, berlinDateTime, currentWorkWeek, formatDay } from "../src/lib/time";

const prisma = new PrismaClient();

/** Einheitliches Demo-Passwort aller Konten (Login-Seite zeigt eine Ausfüllhilfe) */
const DEMO_PASSWORD = "demo1234";
/** Demo-Passwort aus Sprint 1–3 – wird beim Seed auf DEMO_PASSWORD umgestellt, selbst gesetzte Passwörter bleiben */
const LEGACY_DEMO_PASSWORD = "napram-demo";
/** Demo-Zweitpasswort für den HR-Tresor (Sprint 6). Frühere Demo-Zweitpasswörter werden darauf umgestellt. */
const HR_DEMO_PASSWORD = "hr-tresor-2026";
const LEGACY_HR_PASSWORDS = ["demo1234-hr", "napram-demo-hr"];
/** Einmalige Rechte-Migration auf die Sprint-6-Rollenvorlagen (Marker im AuditLog) */
const PERMISSION_MIGRATION = { action: "PERMISSIONS_MIGRATION", entityType: "System", entityId: "sprint6-role-defaults" };

// ─────────────────────────── Stammdaten ───────────────────────────

const LOCATIONS = [
  { code: "ZENTRUM", name: "Standort Zentrum", address: "Demo-Adresse Zentrum", mapX: 29, mapY: 54 },
  { code: "NORD", name: "Standort Nord", address: "Demo-Adresse Nord", mapX: 74, mapY: 27 },
] as const;

const ROOMS = [
  { code: "OP1", name: "OP 1", location: "ZENTRUM", sortOrder: 1 },
  { code: "OP2", name: "OP 2", location: "ZENTRUM", sortOrder: 2 },
  { code: "OP3", name: "OP 3", location: "NORD", sortOrder: 3 },
  { code: "OP4", name: "OP 4 (Regional)", location: "NORD", sortOrder: 4 },
] as const;

const QUALIFICATIONS = [
  { code: "ANAESTH_PFLEGE", name: "Anästhesiepflege", professionGroup: "PFLEGE" },
  { code: "OP_PFLEGE", name: "OP-Pflege", professionGroup: "PFLEGE" },
  { code: "FA_ANAESTH", name: "Facharzt Anästhesie", professionGroup: "ARZT" },
  { code: "REGIONAL", name: "Regionalanästhesie", professionGroup: "ARZT" },
] as const;

type QualCode = (typeof QUALIFICATIONS)[number]["code"];

type SeedUser = {
  key: string;
  name: string;
  email: string;
  role: UserRole;
  professionGroup: ProfessionGroup;
  location: "ZENTRUM" | "NORD" | null;
  quals: QualCode[];
  extraPermissions?: Permission[];
  hrSecondPassword?: boolean;
  sensitive: { contractType: string; weeklyHoursContract: number | null; notes: string };
};

const USERS: SeedUser[] = [
  {
    key: "katrin",
    name: "Katrin Albers",
    email: "k.albers@napram.local",
    role: "PFLEGELEITUNG",
    professionGroup: "PFLEGE",
    location: "ZENTRUM",
    quals: ["ANAESTH_PFLEGE"],
    hrSecondPassword: true,
    sensitive: { contractType: "Vollzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "markus",
    name: "Markus Brenner",
    email: "m.brenner@napram.local",
    role: "DISPONENT",
    professionGroup: "PFLEGE",
    location: "ZENTRUM",
    quals: ["OP_PFLEGE"],
    sensitive: { contractType: "Vollzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "lena",
    name: "Lena Hofmann",
    email: "l.hofmann@napram.local",
    role: "PFLEGEKRAFT",
    professionGroup: "PFLEGE",
    location: "ZENTRUM",
    quals: ["ANAESTH_PFLEGE"],
    sensitive: { contractType: "Vollzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "tobias",
    name: "Tobias Kern",
    email: "t.kern@napram.local",
    role: "PFLEGEKRAFT",
    professionGroup: "PFLEGE",
    location: "ZENTRUM",
    quals: ["ANAESTH_PFLEGE", "OP_PFLEGE"],
    sensitive: { contractType: "Vollzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "aylin",
    name: "Aylin Demir",
    email: "a.demir@napram.local",
    role: "PFLEGEKRAFT",
    professionGroup: "PFLEGE",
    location: "NORD",
    quals: ["ANAESTH_PFLEGE"],
    sensitive: { contractType: "Teilzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "weiss",
    name: "Dr. Julia Weiß",
    email: "j.weiss@napram.local",
    role: "ARZT",
    professionGroup: "ARZT",
    location: "NORD",
    quals: ["FA_ANAESTH", "REGIONAL"],
    sensitive: { contractType: "Vollzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "roth",
    name: "Dr. Stefan Roth",
    email: "s.roth@napram.local",
    role: "ARZT",
    professionGroup: "ARZT",
    location: "ZENTRUM",
    quals: ["FA_ANAESTH"],
    sensitive: { contractType: "Vollzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
  {
    key: "petra",
    name: "Petra Lang",
    email: "p.lang@napram.local",
    role: "VERWALTUNG",
    professionGroup: "VERWALTUNG",
    location: "ZENTRUM",
    quals: [],
    hrSecondPassword: true,
    sensitive: { contractType: "Teilzeit (Demo)", weeklyHoursContract: null, notes: "Fiktiver Demo-Datensatz" },
  },
];

const RULES = [
  {
    key: "QUALIFICATION_REQUIRED",
    name: "Erforderliche Qualifikation fehlt",
    type: "QUALIFICATION_REQUIRED",
    severity: "BLOCK",
    requiresThreshold: false,
    thresholdUnit: null,
    description: "Eine Person ohne die im Bedarf geforderte Qualifikation kann nicht zugewiesen werden.",
  },
  {
    key: "OVERLAP",
    name: "Doppelbelegung / Überlappung",
    type: "OVERLAP",
    severity: "WARN",
    requiresThreshold: false,
    thresholdUnit: null,
    description: "Warnung, wenn sich Dienstzeiten einer Person am selben Tag überschneiden.",
  },
  {
    key: "MIN_REST_HOURS",
    name: "Mindestruhezeit zwischen zwei Diensten",
    type: "MIN_REST_HOURS",
    severity: "WARN",
    requiresThreshold: true,
    thresholdUnit: "Stunden",
    description: "Grenzwert und Ausnahmen sind von der Praxis noch nicht festgelegt. Regel wird nicht ausgewertet.",
  },
  {
    key: "MAX_WORK_HOURS",
    name: "Höchstarbeitszeit",
    type: "MAX_WORK_HOURS",
    severity: "WARN",
    requiresThreshold: true,
    thresholdUnit: "Stunden",
    description:
      "Grenzwert und Bezugszeitraum (Tag/Woche/Ausgleichszeitraum) sind noch nicht festgelegt. Regel wird nicht ausgewertet.",
  },
] as const;

const TRANSPARENCY = [
  // ── Ungeklärt: fachliche Festlegung der Praxis fehlt – das System setzt keine Standardwerte ──
  {
    key: "OPEN_MIN_REST",
    category: "OPEN_DECISION",
    title: "Ruhezeit zwischen zwei Diensten",
    description:
      "Die Mindestruhezeit ist nicht festgelegt. Das System setzt bewusst keinen Standardwert ein und prüft die Regel erst, wenn die Praxis einen Wert hinterlegt hat.",
    ruleKey: "MIN_REST_HOURS",
    owner: "Praxisleitung",
    sortOrder: 10,
  },
  {
    key: "OPEN_MAX_WORK",
    category: "OPEN_DECISION",
    title: "Höchstarbeitszeit",
    description:
      "Höchstarbeitszeit und Bezugszeitraum sind nicht festgelegt. Keine Prüfung im Dienstplan, keine Bewertung in der Auswertung („Grenzwert ungeklärt – keine Bewertung/Kappung“).",
    ruleKey: "MAX_WORK_HOURS",
    owner: "Praxisleitung",
    sortOrder: 20,
  },
  {
    key: "OPEN_BREAK_DEDUCTION",
    category: "OPEN_DECISION",
    title: "Pausenabzug",
    description:
      "Ob und ab wann Pausen automatisch abgezogen werden, ist offen. Gerechnet wird nur mit gestempelten Pausen; Auswertungen ziehen nichts pauschal ab.",
    ruleKey: null,
    owner: "Praxisleitung / Verwaltung",
    sortOrder: 30,
  },
  {
    key: "OPEN_TIME_ROUNDING",
    category: "OPEN_DECISION",
    title: "Rundung von Stempelzeiten",
    description: "Ob Stempelzeiten gerundet werden, ist offen. Gespeichert und ausgewertet werden die unveränderten Rohstempel (minutengenau).",
    ruleKey: null,
    owner: "Praxisleitung / Verwaltung",
    sortOrder: 40,
  },
  // ── Nicht enthalten: bewusst außerhalb des Leistungsumfangs ──
  {
    key: "NOT_PAYROLL",
    category: "NOT_INCLUDED",
    title: "Lohnabrechnung",
    description: "Keine Berechnung von Löhnen, Zuschlägen oder Abzügen. Die Auswertung liefert Zeitdaten mit Herkunftsangabe als CSV – die Abrechnung erfolgt außerhalb.",
    ruleKey: null,
    owner: null,
    sortOrder: 50,
  },
  {
    key: "NOT_EMAIL",
    category: "NOT_INCLUDED",
    title: "E-Mail-Versand",
    description: "Es werden keine E-Mails oder Push-Nachrichten verschickt. Veröffentlichungen, Anträge und Dienstanweisungen sind nur in der App sichtbar.",
    ruleKey: null,
    owner: null,
    sortOrder: 60,
  },
  {
    key: "NOT_PASSWORD_RESET",
    category: "NOT_INCLUDED",
    title: "Passwort-Reset & Zweitpasswort-Änderung",
    description:
      "Kein „Passwort vergessen“, keine Selbständerung von Passwort oder HR-Zweitpasswort. Neue Personen aus Import/Ersteinrichtung erhalten ein Initialpasswort (Demo: demo1234); ein Zweitpasswort für den HR-Tresor lässt sich in der App nicht vergeben.",
    ruleKey: null,
    owner: null,
    sortOrder: 70,
  },
  {
    key: "NOT_INSURANCE_EXPORT",
    category: "NOT_INCLUDED",
    title: "Automatischer Kassen-Export",
    description: "Es gibt keinen automatischen Export an Kassen oder Abrechnungsstellen.",
    ruleKey: null,
    owner: null,
    sortOrder: 80,
  },
  // ── Bekannte Grenzen des MVP ──
  {
    key: "LIMIT_NO_LOGIN",
    category: "KNOWN_LIMITATION",
    title: "Demo-Anmeldung: Personenwechsel ohne Passwort",
    description:
      "Echte Anmeldung mit E-Mail und Passwort ist vorhanden. Für Präsentationen meldet der Wechsler in der Kopfzeile ohne Passwort als andere Person an – im Echtbetrieb mit DEMO_MODE=0 abschalten. Die normale Anmeldung hat (anders als der HR-Tresor) noch keine Sperre nach Fehlversuchen.",
    ruleKey: null,
    owner: null,
    sortOrder: 90,
  },
  {
    key: "LIMIT_IMPORT_CREATE_ONLY",
    category: "KNOWN_LIMITATION",
    title: "Import & Ersteinrichtung legen nur neu an",
    description:
      "Excel-Import und Ersteinrichtung erzeugen ausschließlich neue Standorte, Säle, Personen, Bedarfe und Vorlagen. Ändern, Deaktivieren oder Löschen vorhandener Stammdaten ist in der Oberfläche noch nicht möglich.",
    ruleKey: null,
    owner: null,
    sortOrder: 100,
  },
  {
    key: "LIMIT_LOCAL_DB",
    category: "KNOWN_LIMITATION",
    title: "Lokale SQLite-Datenbank ohne Backup-Konzept",
    description: "Alle Daten liegen in einer lokalen Datei (prisma/dev.db). Backup, Mehrplatzbetrieb und Wiederherstellung sind noch nicht geregelt.",
    ruleKey: null,
    owner: null,
    sortOrder: 110,
  },
] as const;

/** Saalbetrieb pro Wochentag (0 = Mo … 4 = Fr) inkl. OP-Zeit und getrennter Dienstzeiten */
const ROOM_PLAN: Record<
  (typeof ROOMS)[number]["code"],
  {
    days: number[];
    op: [string, string];
    nurse: [string, string];
    doctor: [string, string];
    doctorQual: QualCode;
  }
> = {
  OP1: { days: [0, 1, 2, 3, 4], op: ["07:30", "15:30"], nurse: ["06:40", "16:00"], doctor: ["07:15", "15:45"], doctorQual: "FA_ANAESTH" },
  OP2: { days: [0, 1, 2, 3, 4], op: ["07:30", "15:30"], nurse: ["06:40", "16:00"], doctor: ["07:15", "15:45"], doctorQual: "FA_ANAESTH" },
  OP3: { days: [0, 1, 2], op: ["08:00", "14:00"], nurse: ["07:15", "14:45"], doctor: ["07:45", "14:30"], doctorQual: "FA_ANAESTH" },
  OP4: { days: [0, 2, 3], op: ["08:00", "14:00"], nurse: ["07:15", "14:45"], doctor: ["07:45", "14:30"], doctorQual: "REGIONAL" },
};

/** Besetzung im aktuellen Entwurf: [Tag, Saal] → Personen-Key. Fehlende Einträge = bewusste Lücke. */
const DRAFT_NURSES: Record<string, string> = {
  "0-OP1": "lena", "0-OP2": "tobias", "0-OP3": "aylin", "0-OP4": "katrin",
  "1-OP1": "lena", "1-OP2": "tobias", /* 1-OP3: Lücke (in v1.0 noch Aylin) */
  "2-OP1": "lena", "2-OP2": "tobias", "2-OP3": "aylin", /* 2-OP4: Lücke */
  "3-OP1": "lena", "3-OP2": "aylin", "3-OP4": "katrin",
  "4-OP1": "tobias", "4-OP2": "aylin",
};
const DRAFT_DOCTORS: Record<string, string> = {
  "0-OP1": "roth", "0-OP2": "weiss", /* 0-OP3, 0-OP4: Lücken */
  "1-OP1": "weiss", "1-OP2": "roth", /* 1-OP3: Lücke */
  "2-OP1": "roth", "2-OP2": "weiss", /* 2-OP3, 2-OP4: Lücken */
  "3-OP1": "roth", "3-OP4": "weiss", /* 3-OP2: Lücke */
  "4-OP1": "weiss", "4-OP2": "roth",
};
/** In v1.0 zusätzlich besetzt, im Entwurf wieder entfernt (zeigt: Slot bleibt als Lücke bestehen) */
const V1_ONLY_NURSES: Record<string, string> = { "1-OP3": "aylin" };

// ─────────────────────────── Seed ───────────────────────────

async function seedMasterData() {
  const locations: Record<string, string> = {};
  for (const l of LOCATIONS) {
    const rec = await prisma.location.upsert({
      where: { code: l.code },
      update: { name: l.name, address: l.address },
      create: { code: l.code, name: l.name, address: l.address, mapX: l.mapX, mapY: l.mapY },
    });
    // Kartenposition nur setzen, solange noch keine gewählt wurde (selbst verschobene Pins bleiben)
    if (rec.mapX === null || rec.mapY === null) {
      await prisma.location.update({ where: { id: rec.id }, data: { mapX: l.mapX, mapY: l.mapY } });
    }
    locations[l.code] = rec.id;
  }

  const rooms: Record<string, string> = {};
  for (const r of ROOMS) {
    const rec = await prisma.operatingRoom.upsert({
      where: { code: r.code },
      update: { name: r.name, locationId: locations[r.location], sortOrder: r.sortOrder },
      create: { code: r.code, name: r.name, locationId: locations[r.location], sortOrder: r.sortOrder },
    });
    rooms[r.code] = rec.id;
  }

  const quals: Record<string, string> = {};
  for (const q of QUALIFICATIONS) {
    const rec = await prisma.qualification.upsert({
      where: { code: q.code },
      update: { name: q.name, professionGroup: q.professionGroup },
      create: { code: q.code, name: q.name, professionGroup: q.professionGroup },
    });
    quals[q.code] = rec.id;
  }

  const users: Record<string, { id: string; name: string }> = {};
  for (const u of USERS) {
    const permissions = [...new Set([...ROLE_DEFAULT_PERMISSIONS[u.role], ...(u.extraPermissions ?? [])])];
    const existing = await prisma.user.findUnique({ where: { email: u.email }, select: { id: true, passwordHash: true } });
    if (existing && verifyPassword(LEGACY_DEMO_PASSWORD, existing.passwordHash)) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          passwordHash: hashPassword(DEMO_PASSWORD),
          hrSecondPasswordHash: u.hrSecondPassword ? hashPassword(HR_DEMO_PASSWORD) : null,
        },
      });
    }
    // Altes Demo-Zweitpasswort → neues; selbst gesetzte Zweitpasswörter bleiben unangetastet
    if (existing && u.hrSecondPassword) {
      const cur = await prisma.user.findUnique({ where: { id: existing.id }, select: { hrSecondPasswordHash: true } });
      if (!cur?.hrSecondPasswordHash || LEGACY_HR_PASSWORDS.some((pw) => verifyPassword(pw, cur.hrSecondPasswordHash!))) {
        await prisma.user.update({ where: { id: existing.id }, data: { hrSecondPasswordHash: hashPassword(HR_DEMO_PASSWORD) } });
      }
    }
    const rec = existing
      ? await prisma.user.update({
          where: { email: u.email },
          data: {
            name: u.name,
            role: u.role,
            professionGroup: u.professionGroup,
            // Rechte NICHT überschreiben – sie werden seit Sprint 6 pro Person in der Rechte-Matrix gepflegt
            primaryLocationId: u.location ? locations[u.location] : null,
          },
          select: { id: true, name: true },
        })
      : await prisma.user.create({
          data: {
            name: u.name,
            email: u.email,
            passwordHash: hashPassword(DEMO_PASSWORD),
            hrSecondPasswordHash: u.hrSecondPassword ? hashPassword(HR_DEMO_PASSWORD) : null,
            role: u.role,
            professionGroup: u.professionGroup,
            permissions,
            primaryLocationId: u.location ? locations[u.location] : null,
          },
          select: { id: true, name: true },
        });
    users[u.key] = rec;

    await prisma.userQualification.deleteMany({ where: { userId: rec.id } });
    if (u.quals.length) {
      await prisma.userQualification.createMany({
        data: u.quals.map((q) => ({ userId: rec.id, qualificationId: quals[q] })),
      });
    }
    await prisma.sensitiveEmployeeData.upsert({
      where: { userId: rec.id },
      update: {},
      create: { userId: rec.id, ...u.sensitive },
    });
  }

  // Einmalig: bestehende Personen auf die Sprint-6-Rollenvorlagen setzen (danach nie wieder überschreiben)
  const migrated = await prisma.auditLog.findFirst({ where: { action: PERMISSION_MIGRATION.action, entityId: PERMISSION_MIGRATION.entityId }, select: { id: true } });
  if (!migrated) {
    for (const u of USERS) {
      await prisma.user.update({
        where: { email: u.email },
        data: { permissions: [...new Set([...ROLE_DEFAULT_PERMISSIONS[u.role], ...(u.extraPermissions ?? [])])] },
      });
    }
    await prisma.auditLog.create({ data: { ...PERMISSION_MIGRATION, afterJson: { note: "Rollenvorlagen Sprint 6 angewendet (Seed)" } } });
  }
  // Sprint 7 (einmalig, additiv): Pflegeleitung erhält „Einrichtung & Import“ – übrige Matrix-Einstellungen bleiben unangetastet
  const s7 = { action: "PERMISSIONS_MIGRATION", entityType: "System", entityId: "sprint7-setup-for-lead" };
  if (!(await prisma.auditLog.findFirst({ where: { action: s7.action, entityId: s7.entityId }, select: { id: true } }))) {
    for (const u of await prisma.user.findMany({ where: { role: "PFLEGELEITUNG" }, select: { id: true, permissions: true } })) {
      const perms = Array.isArray(u.permissions) ? (u.permissions as string[]) : [];
      if (!perms.includes("SETUP_MANAGE")) await prisma.user.update({ where: { id: u.id }, data: { permissions: [...perms, "SETUP_MANAGE"] } });
    }
    await prisma.auditLog.create({ data: { ...s7, afterJson: { note: "SETUP_MANAGE für Pflegeleitung ergänzt (Seed)" } } });
  }

  for (const r of RULES) {
    // update: {} – lokal festgelegte Grenzwerte niemals überschreiben
    await prisma.ruleConfig.upsert({
      where: { key: r.key },
      update: {},
      create: { ...r, thresholdValue: null },
    });
  }

  for (const t of TRANSPARENCY) {
    await prisma.systemTransparencyItem.upsert({
      where: { key: t.key },
      update: { title: t.title, description: t.description, category: t.category, sortOrder: t.sortOrder, ruleKey: t.ruleKey, owner: t.owner },
      create: { ...t },
    });
  }
  // Veraltete Einträge früherer Stände entfernen, damit /systemgrenzen exakt dem finalen Stand entspricht
  await prisma.systemTransparencyItem.deleteMany({ where: { key: { notIn: TRANSPARENCY.map((t) => t.key) } } });

  // Wiederkehrende Vorlagen (Saal + Bedarf) – Grundlage für die Wochenplanung
  const templates: Record<string, string> = {};
  for (const [roomCode, plan] of Object.entries(ROOM_PLAN)) {
    for (const d of plan.days) {
      const weekday = d + 1;
      const name = "Regelbetrieb";
      const tpl = await prisma.shiftTemplate.upsert({
        where: { operatingRoomId_weekday_name: { operatingRoomId: rooms[roomCode], weekday, name } },
        update: { opStartTime: plan.op[0], opEndTime: plan.op[1] },
        create: { name, operatingRoomId: rooms[roomCode], weekday, opStartTime: plan.op[0], opEndTime: plan.op[1] },
      });
      await prisma.shiftTemplateDemand.deleteMany({ where: { templateId: tpl.id } });
      await prisma.shiftTemplateDemand.createMany({
        data: [
          {
            templateId: tpl.id,
            label: "Anästhesiepflege",
            requiredProfessionGroup: "PFLEGE",
            requiredQualificationId: quals.ANAESTH_PFLEGE,
            shiftStartTime: plan.nurse[0],
            shiftEndTime: plan.nurse[1],
          },
          {
            templateId: tpl.id,
            label: plan.doctorQual === "REGIONAL" ? "Anästhesist:in (Regional)" : "Anästhesist:in",
            requiredProfessionGroup: "ARZT",
            requiredQualificationId: quals[plan.doctorQual],
            shiftStartTime: plan.doctor[0],
            shiftEndTime: plan.doctor[1],
          },
        ],
      });
      templates[`${d}-${roomCode}`] = tpl.id;
    }
  }

  // Benannte Vorlagen für "Vorlage anwenden" (hängen technisch an OP 1 / Montag, gelten für jeden Saal & Tag)
  const LIBRARY = [
    {
      name: "Standard-OP-Tag",
      op: ["07:30", "15:30"],
      demands: [
        { label: "Anästhesiepflege", group: "PFLEGE" as const, qual: "ANAESTH_PFLEGE" as const, start: "06:40", end: "16:00" },
        { label: "Anästhesist:in", group: "ARZT" as const, qual: "FA_ANAESTH" as const, start: "07:15", end: "15:45" },
      ],
    },
    {
      name: "Kurzer OP-Vormittag",
      op: ["07:30", "13:00"],
      demands: [
        { label: "Anästhesiepflege", group: "PFLEGE" as const, qual: "ANAESTH_PFLEGE" as const, start: "06:45", end: "13:45" },
        { label: "Anästhesist:in", group: "ARZT" as const, qual: "FA_ANAESTH" as const, start: "07:15", end: "13:30" },
      ],
    },
  ];
  for (const t of LIBRARY) {
    const tpl = await prisma.shiftTemplate.upsert({
      where: { operatingRoomId_weekday_name: { operatingRoomId: rooms.OP1, weekday: 1, name: t.name } },
      update: { opStartTime: t.op[0], opEndTime: t.op[1] },
      create: { name: t.name, operatingRoomId: rooms.OP1, weekday: 1, opStartTime: t.op[0], opEndTime: t.op[1] },
    });
    await prisma.shiftTemplateDemand.deleteMany({ where: { templateId: tpl.id } });
    await prisma.shiftTemplateDemand.createMany({
      data: t.demands.map((d) => ({
        templateId: tpl.id,
        label: d.label,
        requiredProfessionGroup: d.group,
        requiredQualificationId: quals[d.qual],
        shiftStartTime: d.start,
        shiftEndTime: d.end,
      })),
    });
  }

  return { locations, rooms, quals, users, templates };
}

type Master = Awaited<ReturnType<typeof seedMasterData>>;

async function seedWeek(m: Master, now: Date) {
  const week = currentWorkWeek(now);
  const monday = week[0];
  const friday = week[4];

  const existing = await prisma.planVersion.findFirst({ where: { periodStart: monday } });
  if (existing) {
    console.log(`• Woche ab ${formatDay(monday, { day: "2-digit", month: "2-digit", year: "numeric" })} existiert bereits – Wochendaten unverändert.`);
    return;
  }

  // 1) Saalpläne + Bedarfe aus den Vorlagen
  const slotByKey: Record<string, { nurse: string; doctor: string }> = {};
  const slotInfo: Record<string, { day: Date; room: string; label: string; start: Date; end: Date }> = {};
  for (const [roomCode, plan] of Object.entries(ROOM_PLAN)) {
    for (const d of plan.days) {
      const day = week[d];
      const rs = await prisma.roomSchedule.create({
        data: {
          date: day,
          operatingRoomId: m.rooms[roomCode],
          opStart: berlinDateTime(day, plan.op[0]),
          opEnd: berlinDateTime(day, plan.op[1]),
          templateId: m.templates[`${d}-${roomCode}`],
        },
      });
      const nurse = await prisma.demandSlot.create({
        data: {
          roomScheduleId: rs.id,
          label: "Anästhesiepflege",
          requiredProfessionGroup: "PFLEGE",
          requiredQualificationId: m.quals.ANAESTH_PFLEGE,
          shiftStart: berlinDateTime(day, plan.nurse[0]),
          shiftEnd: berlinDateTime(day, plan.nurse[1]),
        },
      });
      const doctor = await prisma.demandSlot.create({
        data: {
          roomScheduleId: rs.id,
          label: plan.doctorQual === "REGIONAL" ? "Anästhesist:in (Regional)" : "Anästhesist:in",
          requiredProfessionGroup: "ARZT",
          requiredQualificationId: m.quals[plan.doctorQual],
          shiftStart: berlinDateTime(day, plan.doctor[0]),
          shiftEnd: berlinDateTime(day, plan.doctor[1]),
        },
      });
      slotByKey[`${d}-${roomCode}`] = { nurse: nurse.id, doctor: doctor.id };
      const roomName = ROOMS.find((r) => r.code === roomCode)!.name;
      slotInfo[nurse.id] = { day, room: roomName, label: nurse.label!, start: nurse.shiftStart, end: nurse.shiftEnd };
      slotInfo[doctor.id] = { day, room: roomName, label: doctor.label!, start: doctor.shiftStart, end: doctor.shiftEnd };
    }
  }

  const draftPairs: { slotId: string; userKey: string }[] = [
    ...Object.entries(DRAFT_NURSES).map(([k, u]) => ({ slotId: slotByKey[k].nurse, userKey: u })),
    ...Object.entries(DRAFT_DOCTORS).map(([k, u]) => ({ slotId: slotByKey[k].doctor, userKey: u })),
  ];
  const v1Pairs = [
    ...draftPairs,
    ...Object.entries(V1_ONLY_NURSES).map(([k, u]) => ({ slotId: slotByKey[k].nurse, userKey: u })),
  ];

  const disponent = m.users.markus.id;
  const pflegeleitung = m.users.katrin.id;

  // 2) v1.0 – als Entwurf befüllen, dann veröffentlichen (danach per Trigger eingefroren)
  const publishedAt = berlinDateTime(addDays(monday, -3), "14:00"); // Freitag der Vorwoche
  const v1 = await prisma.planVersion.create({
    data: { periodStart: monday, periodEnd: friday, status: "DRAFT", createdById: disponent },
  });
  await prisma.assignment.createMany({
    data: v1Pairs.map((p) => ({
      demandSlotId: p.slotId,
      userId: m.users[p.userKey].id,
      planVersionId: v1.id,
      assignedById: disponent,
    })),
  });
  const allSlotIds = Object.keys(slotInfo);
  const assignedV1 = new Set(v1Pairs.map((p) => p.slotId));
  const snapshot = {
    label: "v1.0",
    periodStart: monday.toISOString(),
    periodEnd: friday.toISOString(),
    assignments: v1Pairs.map((p) => ({
      slotId: p.slotId,
      date: slotInfo[p.slotId].day.toISOString(),
      room: slotInfo[p.slotId].room,
      demand: slotInfo[p.slotId].label,
      shiftStart: slotInfo[p.slotId].start.toISOString(),
      shiftEnd: slotInfo[p.slotId].end.toISOString(),
      userId: m.users[p.userKey].id,
      userName: m.users[p.userKey].name,
    })),
    openSlotIds: allSlotIds.filter((id) => !assignedV1.has(id)),
  };
  await prisma.planVersion.update({
    where: { id: v1.id },
    data: {
      status: "PUBLISHED",
      label: "v1.0",
      versionMajor: 1,
      versionMinor: 0,
      snapshotJson: snapshot,
      publishedAt,
      publishedById: pflegeleitung,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: pflegeleitung,
      action: "PLAN_PUBLISHED",
      entityType: "PlanVersion",
      entityId: v1.id,
      beforeJson: { status: "DRAFT" },
      afterJson: { status: "PUBLISHED", label: "v1.0", assignments: v1Pairs.length, slots: allSlotIds.length },
      createdAt: publishedAt,
    },
  });

  // 3) Aktueller Entwurf auf Basis v1.0 – Kopie, dann eine Zuweisung entfernen (Slot wird per Trigger wieder OPEN)
  const draftCreatedAt = berlinDateTime(addDays(monday, -1), "18:30");
  const draft = await prisma.planVersion.create({
    data: { periodStart: monday, periodEnd: friday, status: "DRAFT", basedOnId: v1.id, createdById: disponent },
  });
  await prisma.assignment.createMany({
    data: v1Pairs.map((p) => ({
      demandSlotId: p.slotId,
      userId: m.users[p.userKey].id,
      planVersionId: draft.id,
      assignedById: disponent,
    })),
  });
  await prisma.auditLog.create({
    data: {
      actorId: disponent,
      action: "DRAFT_CREATED",
      entityType: "PlanVersion",
      entityId: draft.id,
      afterJson: { basedOn: "v1.0" },
      createdAt: draftCreatedAt,
    },
  });
  for (const [k, userKey] of Object.entries(V1_ONLY_NURSES)) {
    const removed = await prisma.assignment.findUniqueOrThrow({
      where: { demandSlotId_planVersionId: { demandSlotId: slotByKey[k].nurse, planVersionId: draft.id } },
    });
    await prisma.assignment.delete({ where: { id: removed.id } });
    await prisma.auditLog.create({
      data: {
        actorId: disponent,
        action: "ASSIGNMENT_REMOVED",
        entityType: "Assignment",
        entityId: removed.id,
        beforeJson: { demandSlotId: removed.demandSlotId, userId: m.users[userKey].id, userName: m.users[userKey].name },
        afterJson: { demandSlotId: removed.demandSlotId, slotStatus: "OPEN" },
        createdAt: addDays(draftCreatedAt, 0),
      },
    });
  }

  // 4) Offene Mitarbeiter-Anträge (wirken erst nach Entscheidung)
  const nextWeek = addDays(monday, 7);
  await prisma.staffRequest.create({
    data: {
      type: "AVAILABILITY",
      userId: m.users.aylin.id,
      dateFrom: addDays(nextWeek, 3),
      dateTo: addDays(nextWeek, 3),
      note: "Donnerstag nicht verfügbar",
      requestedStatus: "NICHT_VERFUEGBAR",
      reasonSensitive: "Privater Termin (Demo – nur für Berechtigte sichtbar)",
    },
  });
  await prisma.staffRequest.create({
    data: {
      type: "SWAP",
      userId: m.users.tobias.id,
      swapWithUserId: m.users.lena.id,
      demandSlotId: slotByKey["4-OP1"].nurse,
      dateFrom: friday,
      dateTo: friday,
      note: "Tausch Freitagsdienst OP 1 mit Lena Hofmann",
    },
  });

  // 5) Dienstanweisung mit Lesebestätigungen
  const directive = await prisma.directive.create({
    data: {
      title: "Aktualisierte Checkliste Narkosegeräte-Check",
      body: "Ab dieser Woche gilt die aktualisierte Checkliste für den täglichen Geräte-Check vor Saalbeginn. Bitte lesen und bestätigen. (Demo-Inhalt)",
      targetProfessionGroup: "PFLEGE",
      requiresReceipt: true,
      priority: "HOCH",
      validFrom: monday,
      createdById: pflegeleitung,
      createdAt: berlinDateTime(addDays(monday, -3), "13:00"),
    },
  });
  await prisma.directiveReceipt.createMany({
    data: [
      { directiveId: directive.id, userId: m.users.lena.id, readAt: berlinDateTime(addDays(monday, -3), "15:12") },
      { directiveId: directive.id, userId: m.users.tobias.id, readAt: berlinDateTime(monday, "06:31") },
    ],
  });

  // 5b) Hinweis der Disposition zu einem veröffentlichten Dienst (für "Mein Bereich")
  await prisma.planNote.create({
    data: {
      kind: "DISPO_HINWEIS",
      body: "Bitte 10 Minuten früher da sein – Geräte-Check OP 3 nach Wartung. (Demo)",
      authorId: disponent,
      targetUserId: m.users.aylin.id,
      demandSlotId: slotByKey["0-OP3"].nurse,
      createdAt: berlinDateTime(addDays(monday, -3), "14:30"),
    },
  });

  // 6) Rohstempel (nur Zeitpunkte bis "jetzt"), append-only
  const draftAssignments = await prisma.assignment.findMany({
    where: { planVersionId: draft.id },
    select: { userId: true, demandSlot: { select: { shiftStart: true, shiftEnd: true } } },
    orderBy: { demandSlot: { shiftStart: "asc" } },
  });
  const events: { userId: string; type: "CLOCK_IN" | "BREAK_START" | "BREAK_END" | "CLOCK_OUT"; timestamp: Date }[] = [];
  draftAssignments.forEach((a, i) => {
    const jitter = ((i * 7) % 9) - 4; // −4 … +4 Minuten, deterministisch
    const start = a.demandSlot.shiftStart;
    const end = a.demandSlot.shiftEnd;
    const min = (n: number) => n * 60000;
    const breakStart = new Date(start.getTime() + min(5 * 60 + 10 + ((i * 11) % 30)));
    events.push(
      { userId: a.userId, type: "CLOCK_IN", timestamp: new Date(start.getTime() + min(jitter - 2)) },
      { userId: a.userId, type: "BREAK_START", timestamp: breakStart },
      { userId: a.userId, type: "BREAK_END", timestamp: new Date(breakStart.getTime() + min(30)) },
      { userId: a.userId, type: "CLOCK_OUT", timestamp: new Date(end.getTime() + min(Math.abs(jitter) + 1)) },
    );
  });
  const pastEvents = events.filter((e) => e.timestamp <= now);
  if (pastEvents.length) {
    await prisma.rawClockEvent.createMany({ data: pastEvents.map((e) => ({ ...e, source: "SEED" as const })) });
  }

  // 7) Offener Korrekturantrag (Vier-Augen-Prinzip: Prüfung durch andere Person)
  const lenaFirstIn = await prisma.rawClockEvent.findFirst({
    where: { userId: m.users.lena.id, type: "CLOCK_IN", timestamp: { gte: monday } },
    orderBy: { timestamp: "asc" },
  });
  await prisma.timeCorrectionRequest.create({
    data: {
      forUserId: m.users.lena.id,
      rawClockEventId: lenaFirstIn?.id ?? null,
      day: monday,
      requestedType: "CLOCK_IN",
      requestedTimestamp: berlinDateTime(monday, "06:35"),
      reason: "Terminal am Eingang Zentrum reagierte nicht – Dienstbeginn manuell notiert (Demo)",
      requestedById: m.users.lena.id,
    },
  });

  console.log(
    `✔ Woche ${formatDay(monday, { day: "2-digit", month: "2-digit" })}–${formatDay(friday, { day: "2-digit", month: "2-digit", year: "numeric" })}: ` +
      `${allSlotIds.length} Bedarfe, ${draftPairs.length} im Entwurf besetzt, ${allSlotIds.length - draftPairs.length} offen, ` +
      `${pastEvents.length} Rohstempel`,
  );
}

async function main() {
  const now = new Date();
  const master = await seedMasterData();
  console.log(`✔ Stammdaten: ${LOCATIONS.length} Standorte, ${ROOMS.length} Säle, ${USERS.length} Mitarbeitende, ${RULES.length} Regeln`);
  await seedWeek(master, now);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
