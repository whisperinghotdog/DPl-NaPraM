/**
 * Betriebsmodus-Markierung im AuditLog (append-only, daher nicht versehentlich entfernbar).
 * Gesetzt ausschließlich vom Leer-Start (npm run db:init-empty). Ist sie vorhanden, ist der
 * Demo-Modus aus – unabhängig von DEMO_MODE: kein Personenwechsel ohne Passwort, keine Demo-Konten
 * auf der Login-Seite, Initialpasswörter zufällig. `npm run db:reset` löscht die DB-Datei und damit die Markierung.
 * Rein (ohne Server-Importe), damit auch prisma/seed-empty.ts sie nutzen kann.
 */
export const PRODUCTIVE_MARKER = { action: "SYSTEM_MODE", entityType: "System", entityId: "productive" } as const;
