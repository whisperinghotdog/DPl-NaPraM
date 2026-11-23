/**
 * System-Basisdaten ohne Demo-Inhalte: Regeln (Grenzwerte bewusst ungeklärt) und Systemgrenzen.
 * Gemeinsam genutzt von prisma/seed.ts (Demo) und prisma/seed-empty.ts (Leer-Start).
 */
export const RULES = [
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

export const TRANSPARENCY = [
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
