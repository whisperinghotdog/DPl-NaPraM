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

## Disposition, Prüfung & Versionen (Sprint 3)

- **Drag & Drop** (Woche (Säle) und Tag): Personen aus der Seitenleiste „Verfügbares Personal“ auf eine Lücke ziehen oder eingeteilte Personen auf eine andere Lücke ziehen (Umbesetzen). Gleiche Regelprüfung wie im Dialog: Sperre → Abbruch mit Meldung, Warnung → Bestätigung, OK → sofort.
- **Vorlagen:** „Vorlage anwenden“ (Saal + Tage + Vorlage → Saal-Programm mit offenen Bedarfen; Tage mit vorhandenem Programm werden übersprungen). Lesezeichen-Symbol am Saal = Konfiguration als Vorlage speichern. Seed liefert „Standard-OP-Tag“ und „Kurzer OP-Vormittag“.
- **Vorschläge:** Button „Vorschlag“ an jeder Lücke und im Dialog – bis zu 3 Kandidaten mit Begründung (Qualifikation, Zeitkonflikt, Wochenauslastung, Stammstandort, ungeklärte Regeln). „Übernehmen“ weist sofort zu.
- **Prüf-Leiste (OK / Warnung / Sperre / Ungeklärt)** für die angezeigte Woche; Klick öffnet den Prüfbericht mit Sprung zum Slot.
- **Veröffentlichen** (Recht `PLAN_PUBLISH`, nur bei 0 Sperren): Änderungs-Zusammenfassung, optionaler Kommentar → neue eingefrorene Version `v1.1`, `v1.2` … Mitarbeitende („Mein Bereich“) sehen immer die letzte Veröffentlichung.
- **Versionen & Verlauf:** Liste aller Versionen, Read-only-Inhalt, Vergleich mit aktuellem Stand oder anderer Version; lesbares Änderungsprotokoll (Recht `AUDIT_VIEW`) mit Filter nach Zeitraum und Aktion.

Weitere API-Routen: `POST /api/assignments/move`, `GET /api/demand-slots/[id]/suggestions`, `GET|POST /api/templates`, `POST /api/templates/apply`, `POST /api/plan-versions/publish`, `GET /api/plan-versions`, `GET /api/plan-versions/[id]/compare?with=current|<id>`, `GET /api/audit`.

Hinweise:
- Keine Schema-Änderung in Sprint 3. Der Versions-Kommentar steht im eingefrorenen `snapshotJson` (und im AuditLog).
- `ShiftTemplate` hängt laut Modell an Saal + Wochentag; inhaltsgleiche Einträge gleichen Namens werden als eine Vorlage angezeigt und lassen sich auf jeden Saal/Tag anwenden.
- Offene Lücken gelten im Prüfbericht als Information, nicht als Regelverletzung (dafür gibt es keine Regel in `RuleConfig`). Genehmigte Abwesenheiten erscheinen als Warnung „Hinweis, keine Regel“.
- Nach `npm run db:reset` den laufenden Server neu starten (er hält sonst die gelöschte DB-Datei offen).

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
