# Lastenheft DPl-NaPraM (Dienstplanung)


## 0. Loop-Direktive für Claude (Autonome Ausführung)

- [x] Schritt 1 (Analyse): Lies dieses Lastenheft vollständig und identifiziere das erste noch offene Arbeitspaket mit dem Status [ ].
- [x] Schritt 2 (Implementierung): Schreibe den produktionsreifen Code (inkl. Datenbank-Migrationen, API-Endpunkten und UI-Komponenten) ohne Platzhalter oder Mock-Funktionen.
- [x] Schritt 3 (Verifikation): Schreibe Unit- und Integrationstests für die Anforderung und führe Typecheck, Linter sowie die gesamte Test-Suite aus.
- [x] Schritt 4 (Dokumentation): Setze die Checkbox erst dann von [ ] auf [x], wenn alle Tests fehlerfrei durchlaufen und keine Regressionen vorliegen.
- [x] Schritt 5 (Endlosschleife): Wiederhole die Schritte 1 bis 4 autonom, bis ausnahmslos jede Checkbox in diesem Dokument auf [x] steht.

## 1. Systemarchitektur & Datenmodell (SaaS-Basis)

- [x] Mandantenfähigkeit: Jede Datenbanktabelle besitzt eine organization_id zur strikten Datentrennung für den späteren SaaS-Verkauf.
- [x] Rollen & Rechte (RBAC): Authentifizierung mit 3 Zugriffsstufen: Admin (Vollzugriff), Planer (Matrix & Freigaben) und Mitarbeiter (eigener Plan & Anträge).
- [x] Mitarbeiter-Stammdaten: Speicherung von 5-Buchstaben-Kürzel (z. B. JaGei), Name, Vertrags-Sollstunden, Urlaubsanspruch, Stundensaldo und Qualifikation.
- [x] 5 Qualifikationen: Systemweite Unterstützung der Rollen Anästhesiepflege (A), Facharzt (F), Honorararzt (H), Student (S) und Verwaltung (V).
- [x] 21 Standorte & 53 Dienst-Typen: Seeding der 19 OP-Standorte (OCM, LMC, IMP1–IMP4, IMP, BBM, DES, KLE, MUD, BUC, STE, ENG, LIS, DER, ART, AAI, SCH) plus PRS und VWT inkl. Standard-Startzeiten je Rolle.
- [x] Abwesenheits-Logik: Unterstützung von Urlaub (-U), Krank (-K) und Freizeitausgleich (-FZA sowie Synonym -ZA) inkl. automatischer Verrechnung der Tages-Sollstunden.

## 2. Smart-Parser & Zeiterfassungs-Logik

- [x] Inline-Kürzel-Erkennung: Ein Parser zerlegt Texteingaben in der Planungszelle automatisch in Mitarbeiter-ID, Zeitmodifikator, Status und Zusatz-Tags.
- [x] Endzeit-Modifikator: Eingaben wie JaGei-13:00 oder RaNus bis 12 übernehmen die Standard-Startzeit des Standorts und setzen das Dienstende auf die angegebene Uhrzeit.
- [x] Startzeit-Modifikator: Eingaben wie UlBac ab 06:15 überschreiben den Standort-Standardbeginn und behalten das geplante OP-Ende bei.
- [x] Abwesenheits-Modifikator: Eingaben wie SaHei-U, NiHay-K oder MoKol-FZA buchen den jeweiligen Abwesenheitsstatus und sperren die Person für OP-Zuweisungen am selben Tag.
- [x] Zusatz-Tags: Erkennung und korrekte Zuordnung der Marker Einarb. (Einarbeitung), Hosp. (Hospitation), HO (Home Office) und abgemeldet am ... (OP-Absage durch Operateur).
- [x] Netto-Stundenberechnung: Automatischer Abzug gesetzlicher Pausen (30 Min. ab 6 Std., 45 Min. ab 9 Std. Arbeitszeit) und Echtzeit-Aktualisierung des Mitarbeiter-Stundenkontos.

## 3. Regel-Engine (Warnen statt Blockieren)

- [x] Arbeitszeitgesetz-Prüfung: Echtzeit-Check auf maximale tägliche Arbeitszeit (10 Std.) sowie Einhaltung der gesetzlichen Ruhezeit von mindestens 11 Stunden zwischen zwei Diensten.
- [x] Kollisions- & Qualifikations-Check: Prüfung auf Doppelbuchungen zur selben Zeit, Einteilung trotz eingetragener Abwesenheit (-U, -K, -FZA) oder fehlende Rollen-Qualifikation.
- [x] Non-Blocking Override: Regelverstöße erzeugen ein visuelles Warn-Icon mit Tooltip direkt in der Matrix-Zelle, blockieren das Speichern durch den Planer jedoch niemals.

## 4. Arbeitgeber-UI (Desktop-Planungsmatrix)

- [x] 2-Zeilen-Standort-Grid: Darstellung der Standorte mit zwei Zeilen pro Tag: obere Zeile für Ärzte (F/H), Operateur und OP-Zeitspanne, untere Zeile für Pflege (A/S).
- [x] Excel-Tastatursteuerung: Flüssige Navigation per Pfeiltasten, Tab und Enter, direkte Texteingabe über den Smart-Parser sowie Copy-Paste und Drag-and-Drop von Schichten.
- [x] Spalten-Gruppierung: Umschaltbare Ansicht zwischen Einzelstandorten und kompakten Sammelspalten (z. B. Buchberger / Desmyttére / Engelschalk).
- [x] Wochenvorlagen & Rollout: Funktion zum Speichern wiederkehrender Standardwochen und 1-Klick-Übertragung auf zukünftige Zeiträume.
- [x] Antrags-Inbox: Seitenleiste zur sofortigen 1-Klick-Genehmigung oder Ablehnung von offenen Urlaubs-, FZA-, Wunschdienst- und Schichttausch-Anträgen.

## 5. Arbeitnehmer-UI (Mobile App / PWA)

- [x] Persönliches Dashboard: Mobile-First-Ansicht mit aktuellem Dienstplan, Echtzeit-Stundenkonto (Überstundensaldo) und verbleibenden Urlaubstagen.
- [x] Selbstbestimmungs-Workflows: 2-Klick-Formulare zum Eintragen von Wunschschichten, allgemeinen Verfügbarkeiten sowie Urlaubs- und -FZA-Anträgen.
- [x] Digitaler Schichttausch: Auswahl einer eigenen Schicht zur Tauschanfrage an qualifizierte Kollegen mit anschließender Freigabe durch den Planer.
- [x] Echtzeit-Benachrichtigungen: Push-/In-App-Alerts bei veröffentlichten Dienstplänen, kurzfristigen Schichtänderungen an eigenen Diensten oder bearbeiteten Anträgen.

## 6. Definition of Done (Abnahmekriterien für den Loop-Abschluss)

- [x] 100 % Testabdeckung der Kernlogik: Automatisierte Tests für alle 53 Dienst-Kombinationen, alle Parser-Ausdrücke (-HH:MM, ab, bis, -U, -FZA, -K) und alle ArbZG-Regeln sind grün.
- [x] Fehlerfreier Build: Produktion-Build, Linter und Type-Checker laufen ohne Fehler oder Warnungen durch.
- [x] Demo-Seed-Daten: Ein ausführbares Seed-Skript lädt alle NaPraM-Standorte, Beispiel-Operateure und Test-Mitarbeiter für den sofortigen Live-Test.
