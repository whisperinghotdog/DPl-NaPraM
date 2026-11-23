# NaPraM Dienstplan – Sprint 1

Lokal laufende Dienstplan- und Zeiterfassungs-Webanwendung für eine ambulante OP-/Anästhesiepraxis.
Stack: Next.js 16 (App Router, TypeScript, Tailwind 4) · Prisma 6 · SQLite · lucide-react.

## Start

Voraussetzung: Node.js 20.9+ (getestet mit Node 22).

```bash
npm install          # installiert Pakete und generiert den Prisma-Client
npm run db:setup     # Schema anlegen + Schutz-Trigger + Demo-Daten für die laufende Woche
npm run dev          # http://localhost:3000
```

Produktiv-Build lokal: `npm run build && npm start`

| Befehl | Zweck |
|---|---|
| `npm run db:push` | Schema in `prisma/dev.db` übernehmen |
| `npm run db:guards` | SQLite-Trigger für Fachregeln anlegen (nach **jedem** `db:push` ausführen) |
| `npm run db:seed` | Demo-Daten (idempotent) |
| `npm run db:setup` | alle drei Schritte |
| `npm run db:reset` | Datenbank löschen und komplett neu aufbauen |

## Datenmodell (prisma/schema.prisma)

- **OP-Zeit ≠ Dienstzeit**: `RoomSchedule` (reine Saal-OP-Zeit) und `DemandSlot` (Bedarf mit eigener Dienstzeit, Berufsgruppe, Qualifikation).
- **Lücken bleiben sichtbar**: `Assignment` ist optional und 1:1 je Slot und Planversion. Löschen entfernt nur die Zuweisung; der Slot wird per Trigger wieder `OPEN`.
- **Versionen**: `PlanVersion` als `DRAFT` oder `PUBLISHED` (`v1.0`, `v1.1` …) mit `snapshotJson`. Veröffentlichte Versionen und ihre Zuweisungen sind eingefroren.
- **Regeln**: `RuleConfig` mit `requiresThreshold` + `thresholdValue = null` → Status **Ungeklärt**. Es werden nie Standardwerte eingesetzt.
- **Sensible Daten**: `SensitiveEmployeeData` als eigene Tabelle; `passwordHash`, `hrSecondPasswordHash` und `StaffRequest.reasonSensitive` sind im App-Client global per `omit` ausgeblendet (`src/lib/db.ts`).
- **Zeiterfassung**: `RawClockEvent` append-only, Korrekturen nur über `TimeCorrectionRequest`.

### Auf Datenbankebene erzwungen (prisma/db-guards.sql)

Prisma erzeugt keine Trigger/CHECKs, daher zusätzlich 18 SQLite-Trigger:

- `AuditLog` und `RawClockEvent`: kein UPDATE/DELETE
- `TimeCorrectionRequest`: `reviewedById ≠ requestedById`; Entscheidung nur mit Prüfer
- `PlanVersion` (PUBLISHED) und deren `Assignment`s: unveränderlich
- `DemandSlot.status` folgt den Entwurfs-Zuweisungen
- `StaffRequest.planVisibleStatus` nur bei `APPROVED`
- Dienst-/OP-Ende nach Beginn

## Planung (Sprint 2) – `/dienstplan`

- **4 Ansichten:** Tag (Zeitachse: OP-Zeit je Saal, darunter Bedarfe mit eigener Dienstzeit), Woche (Säle), Woche (Personen, fixierte Lückenzeile), Monat (Besetzung je Tag, Klick → Tag).
- **Steuerleiste:** Zeitraum vor/zurück, „Heute“, Filter Standort/Berufsgruppe, „Nur Lücken hervorheben“, Live-Lückenzähler. Alles steht in der URL (teilbar).
- **Bearbeiten im Entwurf** (Recht `PLAN_EDIT`, Demo-Rollen Pflegeleitung/Disponent):
  - Lücke anklicken → Kandidaten nach Qualifikations-Passung; Sperr-Regeln deaktivieren „Zuweisen“, Warn-Regeln verlangen eine Bestätigung.
  - Besetzung anklicken → „Entfernen“ löscht nur das Assignment, der Slot wird zur Lücke.
  - „+ Saal-Programm / Bedarf“ legt OP-Zeit und Bedarfe an (ergänzt ein bestehendes Programm).
  - Gibt es für die Woche noch keinen Entwurf, wird er aus der letzten Veröffentlichung kopiert.
- **Markierung** (gelber Rahmen): Abweichung des Entwurfs gegenüber der letzten Veröffentlichung bzw. „neu seit v1.0“.
- **Stammdaten:** `/stammdaten` zeigt Standorte, Säle, Personal mit Qualifikationen – ohne HR-Daten.

API-Routen (jede Änderung schreibt ins `AuditLog`):

| Methode | Route | Zweck |
|---|---|---|
| GET | `/api/demand-slots/[id]/candidates` | Kandidaten inkl. Regelprüfung |
| POST | `/api/assignments` | Zuweisen (`acceptWarnings` für Warn-Regeln) |
| DELETE | `/api/assignments/[id]` | Besetzung entfernen |
| POST | `/api/room-schedules` | Saal-Programm + Bedarfe anlegen/ergänzen |

Regelauswertung (`src/lib/plan/rules-engine.ts`): Wirkung kommt aus `RuleConfig.severity`; ungeklärte Regeln werden nicht geprüft und im Dialog als „nicht geprüft“ ausgewiesen.

## Demo-Daten

- 2 Standorte, 4 OP-Säle, 8 fiktive Mitarbeitende, 4 Qualifikationen
- Laufende Woche Mo–Fr: 32 Bedarfe, 24 besetzt (75 %), 8 offene Lücken
- `v1.0` veröffentlicht + Entwurf mit einer Änderung (eine Zuweisung entfernt → Lücke)
- 4 Regeln (1 sperrend, 1 warnend, 2 ungeklärt), 2 offene Anträge, 1 Dienstanweisung, Rohstempel bis „jetzt“, 1 offener Korrekturantrag
- Demo-Passwort aller Konten: `napram-demo` (HR-Zweitpasswort: `napram-demo-hr`) – Login folgt in einem späteren Sprint

Der Seed erzeugt Wochendaten für die Woche, in der er ausgeführt wird. Für eine neue Woche einfach `npm run db:seed` erneut ausführen; für einen sauberen Neustart `npm run db:reset`.

## Hinweise

- Der **Demo-Rollenwechsler** in der Kopfzeile setzt nur ein Cookie und ersetzt keine Anmeldung.
- Zeitpunkte werden in UTC gespeichert und in Europe/Berlin angezeigt; Kalendertage als 00:00 UTC.
- Prisma ist bewusst auf v6 fixiert (npm-„latest“ zeigte beim Aufsetzen auf eine 8.0-RC).
