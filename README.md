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

## Konto, Mitarbeiter-Portal, Anträge & Dienstanweisungen (Sprint 4)

- **Anmeldung** unter `/login` (E-Mail + Passwort gegen `User.passwordHash`, scrypt). Session als signiertes HttpOnly-Cookie (12 h), ohne Zusatzpakete. Aufklappbare Ausfüllhilfe mit allen Demo-Konten.
- **Demo-Wechsler** in der Kopfzeile meldet tatsächlich als gewählte Person an (ohne Passwort, protokolliert als `DEMO_USER_SWITCH`). **Abmelden**-Button daneben.
- **`/mein-bereich`** (mobile-first, Schalter „Smartphone-Vorschau (390px)“):
  - *Mein Plan*: nur Dienste aus der jeweils **zuletzt veröffentlichten** Version (nie Entwurf) mit Standort, Saal, Dienstzeit, OP-Laufzeit und „Stand: v1.x“. Hinweise der Disposition und eigene Rückfragen je Dienst.
  - *Anträge & Tausch*: Dienstwunsch, Urlaub/Abwesenheit (vertraulicher Grund getrennt gespeichert), Verfügbarkeit, Diensttausch (eigener veröffentlichter Dienst + optionaler Partner gleicher Berufsgruppe). **Ein Antrag ändert den Plan nicht** – die Route schreibt nur Antrag + Protokoll, der Trigger verhindert Planwirkung vor Genehmigung.
  - *Dienstanweisungen*: an Person/Berufsgruppe/Standort gerichtet, `UNGELESEN` hervorgehoben, „Gelesen & verstanden bestätigen“ mit Zeitstempel.
- **`/disposition`** „Anträge & Anweisungen“ (Navigation mit Zähler):
  - Offene Anträge ohne vertrauliche Gründe; zeigt betroffene Dienste. Genehmigen/Ablehnen mit Kommentar (Vier-Augen: nicht den eigenen Antrag). Genehmigung macht wirksam: Urlaub/Verfügbarkeit → Planstatus (Konflikte erscheinen als Warnung in der Plan-Prüfung); Tausch → wird **im Entwurf** ausgeführt (Partner übernimmt oder Dienst wird zur Lücke), für Mitarbeitende erst nach Veröffentlichung sichtbar.
  - Dienstanweisungen erstellen (Titel, Text, Priorität, Zielgruppe Alle/Berufsgruppe/Standort) mit Lesestatus „x von y gelesen“ und Liste, wer wann quittiert hat.
- **Hinweise im Plan:** Im Besetzungsdialog des Dienstplans Verlauf aus Rückfragen und Hinweisen; Sprechblasen-Zähler am Slot; in „Woche (Personen)“ Hinweis an eine Person zum Wochenplan.

Umgebungsvariablen (optional): `SESSION_SECRET` (≥ 32 Zeichen; sonst wird `.napram-session-secret` lokal erzeugt), `DEMO_MODE=0` schaltet Ausfüllhilfe und Personenwechsel ab, `SESSION_SECURE=1` setzt das Cookie nur über HTTPS.

Schema (additiv, Trigger bleiben erhalten – geprüft mit bestehender Sprint-3-Datenbank): neue Tabelle `PlanNote`; `StaffRequest.requestedStatus` und `StaffRequest.demandSlotId`; `Directive.priority`. Bestehende Datenbank: `npm run db:push && npm run db:guards && npm run db:seed`.

Rechte: Disponent hat zusätzlich `REQUEST_DECIDE` (Anträge entscheiden), aber nicht `DIRECTIVE_MANAGE`.

## Zeiterfassung (Sprint 5) – `/zeiterfassung`

- **1-Tap-Stempeluhr** (mobile-first, Buttons 64 px, Smartphone-Vorschau): Live-Uhr, Status (Nicht eingestempelt / Im Dienst seit / In Pause seit / Feierabend) und nur der jeweils passende Button (Kommen · Pause starten / Gehen · Pause beenden). Zeitpunkt = Serverzeit; unpassende Stempel (z. B. Doppel-Tap) lehnt die API mit 409 ab. Schnellzugriff-Kachel oben in „Mein Bereich“.
- **Rohstempel unveränderlich:** jeder Tap = neuer `RawClockEvent` (append-only per Trigger) + AuditLog. Tages-Timeline mit Badge „Rohstempel · unveränderlich“ und Wochenübersicht.
- **Berechnung nur aus Stempeln** (`src/lib/time-calc.ts`): Arbeitszeit = Anwesenheit minus gestempelte Pausen. Keine automatischen Pausenabzüge, keine Rundung, keine Grenzwerte; fehlt „Gehen“ an einem vergangenen Tag, wird kein Ende angenommen („unvollständig“). Unplausible Reihenfolgen werden gemeldet und übersprungen.
- **Korrektur beantragen** je Rohstempel oder „+ Fehlenden Stempel nachmelden“: Original nur lesend, beantragte Zeit, Pflicht-Begründung → `TimeCorrectionRequest` (OFFEN). Tab „Meine Korrekturen“ mit Status, Prüfer, Kommentar.
- **Prüfung & Freigabe** (Recht `TIME_CORRECTION_REVIEW`, Zähler im Tab): Vorher (Rohstempel, „bleibt unverändert erhalten“) / Nachher (Korrektur + Begründung) und Auswirkung auf die Tagesarbeitszeit. **Vier-Augen-Prinzip dreifach:** UI sperrt eigene Anträge, API antwortet 403, SQLite-Trigger bricht ab.
- **Nach Genehmigung:** Rohstempel bleibt gespeichert und wird durchgestrichen mit „Rohstempel unverändert“ gezeigt, daneben grün „Korrigiert: HH:MM · genehmigt von …“; Tageswerte „laut Rohstempeln“ und „effektiv“ nebeneinander.
- **Team heute** (Recht `TIME_VIEW_ALL`): Status und Arbeitszeit aller, die heute gestempelt haben.

Hinweis: Prisma meldet Abbrüche durch SQLite-Trigger bei typisierten Abfragen als Fehler `P2003` (ohne Trigger-Text). Die API übersetzt das in eine verständliche Meldung; die Vier-Augen-Route antwortet dann mit 403.

## Rechte, HR-Tresor, Live & Auswertung (Sprint 6)

**Rechte & Routenschutz**
- Eine Regelquelle `src/lib/access.ts` für Navigation, Seiten-Guards (`Guarded`) und Proxy. Ohne Recht: Menüpunkt fehlt; direkter Aufruf → echte **HTTP 403**-Hinweisseite (Proxy), bei Client-Navigation 403-Hinweis in der App; APIs antworten 401/403.
- Rollenvorlagen (Sprint 6): Pflegekraft/Arzt nur `REQUEST_CREATE` + `TIME_CLOCK_SELF` (kein Dienstplan/Entwurf – ihr Plan steht in „Mein Bereich“). Verwaltung: Plan nur lesen, Zeitprüfung, Auswertungen, Rechte, Einrichtung. Neu: `STAFF_MANAGE`, `LIVE_VIEW`.
- Schlüssel ↔ Vorgabe: `TIME_CORRECTION_REVIEW` = TIME_REVIEW, `HR_SENSITIVE_VIEW` = HR_SENSITIVE_READ, `DIRECTIVE_MANAGE` = DIRECTIVE_CREATE, `REPORT_VIEW` = REPORTS_VIEW (bestehende Schlüssel bewusst behalten).
- **Berechtigungs-Matrix** `/stammdaten?tab=rechte` (Recht `STAFF_MANAGE`): Toggle je Person und Recht, Abweichung von der Rollenvorlage markiert, „Vorlage“ setzt zurück. Speichert sofort, wirkt beim nächsten Seitenaufruf der Person (Rechte werden je Anfrage aus der DB gelesen), AuditLog `PERMISSION_GRANTED/REVOKED/PERMISSIONS_RESET`.
- **Schutzregel:** `STAFF_MANAGE` bleibt immer bei mindestens einer aktiven Person (gilt für Entzug und Reset, auch bei sich selbst).
- Seed setzt Rechte nur beim Anlegen; einmalige Migration auf die Sprint-6-Vorlagen (Marker `PERMISSIONS_MIGRATION` im AuditLog). Danach überschreibt `db:seed` keine Rechte mehr.

**HR-Tresor** `/stammdaten?tab=hr` (Recht `HR_SENSITIVE_VIEW`)
- Standardmäßig gesperrt. Zweitpasswort (`hrSecondPasswordHash`, Demo: `hr-tresor-2026`) → HttpOnly-Cookie `napram-hr` (SameSite strict, 10 Min., an die Person gebunden, nicht als Sitzung verwendbar), Countdown, „Sofort wieder sperren“. Neue Anmeldung/Personenwechsel sperrt ebenfalls.
- Daten (`SensitiveEmployeeData`, `StaffRequest.reasonSensitive`) nur über `GET /api/hr/sensitive` – prüft Recht **und** Cookie, sonst 403. Kein Server-Rendering sensibler Inhalte.
- AuditLog: `HR_UNLOCK_SUCCESS`, `HR_UNLOCK_FAILED` (Grund + Versuchsnummer), `HR_LOCKED`, `HR_SENSITIVE_VIEWED` (nur Anzahl) – nie Passwort oder Inhalt. Nach 5 Fehlversuchen 10 Min. Sperre.
- Doppelcheck: `reasonSensitive` ist per globalem Prisma-`omit` ausgeblendet; getestet: nicht in HTML/RSC von `/dienstplan`, `/disposition` und 8 Plan-/Dispo-APIs.

**`/live-auswertung`** (alte Adresse `/live` leitet um)
- Tab **Live-Übersicht** (`LIVE_VIEW`): heute je Standort → Saal: OP-Zeit, Besetzung laut veröffentlichter Version, Live-Status aus heutigen Rohstempeln (Im Dienst seit / In Pause seit / Noch nicht eingestempelt / Feierabend), Lücken rot, Zähler offene Anträge + ungelesene Dienstanweisungen (nach Stammstandort), „Jetzt aktualisieren“ mit Abfragezeit, optional alle 60 s.
- Tab **Auswertungen** (`REPORT_VIEW`): aktuelle Woche/Monat, Standortfilter. Je Person + Gesamt: geplant (veröffentlicht), roh, effektiv (+ genehmigte Korrekturen), offene Korrekturen, unvollständige Tage, Besetzungsquote. Jede Zahl mit Herkunftsangabe („Quelle … (Stand …) · Nicht eingerechnet …“). Fehlende Grenzwerte: „Grenzwert ungeklärt – keine Bewertung/Kappung“.
- **CSV-Export** `GET /api/reports/export` (Semikolon, UTF-8-BOM, Dezimalkomma, Spalten „Herkunft Plan/Ist“), AuditLog `REPORT_EXPORTED`.

## Demo-Daten

- 2 Standorte, 4 OP-Säle, 8 fiktive Mitarbeitende, 4 Qualifikationen
- Laufende Woche Mo–Fr: 32 Bedarfe, 24 besetzt (75 %), 8 offene Lücken
- `v1.0` veröffentlicht + Entwurf mit einer Änderung (eine Zuweisung entfernt → Lücke)
- 4 Regeln (1 sperrend, 1 warnend, 2 ungeklärt), 2 offene Anträge, 1 Dienstanweisung, Rohstempel bis „jetzt“, 1 offener Korrekturantrag
- Demo-Passwort aller Konten: `demo1234` (HR-Zweitpasswort Pflegeleitung/Verwaltung: `hr-tresor-2026`; alte Demo-Zweitpasswörter werden beim Seed umgestellt). Bestehende Datenbanken mit dem alten Demo-Passwort werden beim nächsten `npm run db:seed` umgestellt; selbst gesetzte Passwörter bleiben.

Der Seed erzeugt Wochendaten für die Woche, in der er ausgeführt wird. Für eine neue Woche einfach `npm run db:seed` erneut ausführen; für einen sauberen Neustart `npm run db:reset`.

## Hinweise

- Der **Demo-Rollenwechsler** in der Kopfzeile setzt nur ein Cookie und ersetzt keine Anmeldung.
- Zeitpunkte werden in UTC gespeichert und in Europe/Berlin angezeigt; Kalendertage als 00:00 UTC.
- Prisma ist bewusst auf v6 fixiert (npm-„latest“ zeigte beim Aufsetzen auf eine 8.0-RC).
