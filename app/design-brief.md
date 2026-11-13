# Design brief: NaPraM Tagesansicht (Prototyp, Ausbaustufe 1)

## Design read
Für Disponentinnen und Disponenten von NaPraM, die morgens prüfen, welche OP-Säle an welchem Standort besetzt sind und wo noch Bedarf offen ist. Register: ruhig, sachlich, vertrauenswürdig, sofort lesbar.

## Concept spine
"Die Dispositionstafel": Jeder Saal ist eine Zeile auf einer Tafel, jeder Bedarf ein fester Steckplatz (Arztplatz, Pflegeplatz). Ein Platz existiert immer, auch leer. Eine Person steckt im Platz oder nicht. Das Detail ist die Karteikarte hinter dem Steckplatz.

## Delivery tier
editorial (vom Nutzer gewählt: nicht animiert, sparsamer Build). Nur motivierte Mikrobewegung: Detail-Schublade gleitet ein, Steckplatz hebt sich beim Zeigen leicht an.

## Animation mode
Animation mode: non-animated — user picked Non-animated at intake (sparsamer Build-Modus).

## Locked palette (Markenfarben von narkosepraxismuenchen.de, vom Nutzer als Hausmarke angegeben)
- Primär Blau #0755b5, Blau dunkel #073b82, Navy #062b5d
- Flächen: Eis #eaf3ff, Hell #f5f9ff, Papier #f4f7fb, Weiß #ffffff
- Linien #d9e3ee, Regel #8fb4dd; Text #12233a, Text sekundär #4d6176
- Status nur unterstützend (immer mit Wort): Besetzt #1d6b47 auf #e5f3eb; Unbesetzt #a8431a auf #fdefe7, gestrichelt
- Demo-Kennzeichnung: Warnschraffur #ffd45e / #f4c437 auf Navy
Begründung: Das ist die bestehende NaPraM-Webpalette; die Disposition soll sich wie ein Werkzeug des Hauses anfühlen.

## Locked type
"Helvetica Neue", Helvetica, Arial (Markenschrift der NaPraM-Website). Tabellarische Ziffern für alle Zeiten. Keine Serife.

## Section plan (eine Arbeitsansicht, keine Marketingseite)
1. Demo-Leiste (sticky, immer sichtbar, auch im Detail wiederholt)
2. Kopf: echtes NaPraM-Logo + Titel "Tagesansicht Disposition"
3. Steuerleiste: Datum mit Vor/Zurück, Demotage-Sprünge, Standort-Segmentfilter
4. Zusammenfassung (Säle, Plätze, unbesetzt) + Bedienhinweis
5. Tafel: je Standort ein Block (Typ-Pill wiederkehrend/Einzeltermin), je Saal eine Zeile mit OP-Zeit, Arztplatz, Pflegeplatz
6. Leerzustände (Tag ohne Demodaten, Standort an diesem Tag nicht eingeplant)
7. Detail-Schublade (natives Dialogelement, Tastatur und Escape)
8. Helles Planungsterminal (Nutzerwunsch vom 12.11.2026): unten angedockt, ein- und ausblenden per Shift + P P, Terminal-Symbol oder Escape. Fehlertolerante deutsche Sätze statt starrer Befehle (Reihenfolge, Groß- und Kleinschreibung, Füllwörter und kleine Tippfehler egal), klickbare Beispiele und Vorschläge, Rückfrage statt Raten, Rückfrage vor dem Zurücksetzen, "rückgängig" jederzeit. Datum 17.nov (aktuelles Jahr) oder 17.11.2027. Änderungen aktualisieren die Ansicht sofort und werden gelb markiert. Nur Sitzungszustand im Browser, keine Speicherung.

## Asset plan
- Logo: NaPraM-Logo von der Website des Nutzers (public/assets/napram-logo.png)
- Icon-Set: eigenes, im Code gezeichnetes Linien-Set (Stethoskop, Pflege-Kreuz, Studierenden-Hut, Uhr, Standort, offenes Ende, Haken, Strichkreis)
- Keine Fotos oder generierten Bilder in der Ansicht (Nutzervorgabe: keine KI-Bildfunktion, ruhiges Werkzeug)
- Launch-Cover, OG-Bild und Favicon über das Branding-Paket (nur Metadaten, nicht im Bildschirm)
- Ein Referenz-Board für den einen Bildschirm (refs/board-tagesansicht.png)

## CTA inventory (jede Bedienung mit eigener Identität)
- Tag-Schritt-Pfeile: quadratische Eis-Kacheln mit Chevron
- Datumsfeld: natives Datumsfeld mit Blau-Kontur
- Demotage-Sprünge: Text mit Unterstreichung als Zustand
- Standortfilter: Segmentleiste, gewählter Teil voll Blau
- Steckplatz-Karten: weiße Karten, leer = gestrichelt orange
- Schließen im Detail: Rahmen-Knopf mit X und Wort
- Leerzustand: "Alle Standorte zeigen" als gefüllter Knopf, Demotag-Kapseln

## Ausbau auf alle Stufen (Nutzerauftrag „complete the whole project“, 12.11.2026)
Stufen 1b bis 8 als Demo mit D1-Datenbank, Testkonten und serverseitigen Rechten: Monat, Formulare, Speicherung, Anweisungen/Kommentare, Programme/Bedarf/Absage, Verfügbarkeit/Abwesenheit/Wünsche, Prüfregeln mit festlegbarem Modus, geteilte Einsätze/Einarbeitung/Vorlagen, Versionen/Veröffentlichung/Verlauf, Sicherung/Wiederherstellung, Excel-Vorschau und kontrollierte Übernahme, Mitarbeiterportal, Tausch/Übernahme/Börse (letztere abschaltbar, standardmäßig aus), Zeiterfassung mit Korrektur und Freigabe, Zeitkonto ohne erfundenen Saldo, Auswertung, Export. Gleiche Palette, Typografie und Komponentensprache wie Ausbaustufe 1.

## Ausdrücklich nicht gebaut
Echtbetrieb mit echten Personaldaten (Pilot 4f braucht Entscheidungen O01 bis O12), automatische Besetzung, Prognosen/KI, E-Mail- oder SMS-Benachrichtigungen, GPS beim Stempeln, erfundene Ruhe-, Pausen- oder Vertragsregeln, Zeitkonto-Saldo ohne bestätigte Regeln.
