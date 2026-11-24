/**
 * Kontexthilfe je Bereich + Begriffserklärung.
 * Rein (keine Server-Importe) – wird vom Hilfe-Panel im Client gelesen.
 */

export type PageHelp = {
  title: string;
  /** Ein Satz: wofür ist dieser Bereich da? */
  purpose: string;
  /** Typischer Ablauf in nummerierten Schritten */
  steps: string[];
  /** Kurze Hinweise / Stolpersteine */
  tips?: string[];
  /** Begriffe aus dem Glossar, die hier besonders wichtig sind */
  terms?: string[];
};

const HELP: { prefix: string; help: PageHelp }[] = [
  {
    prefix: "/dienstplan",
    help: {
      title: "Dienstplan",
      purpose: "Hier wird der Wochenplan erstellt: Lücken besetzen, Plan prüfen und für alle veröffentlichen.",
      steps: [
        "Rot gestrichelte Karten sind Lücken. Lücke anklicken → passende Person wählen, oder Person aus „Verfügbares Personal“ auf die Lücke ziehen.",
        "„Vorschlag“ an einer Lücke zeigt bis zu drei passende Personen mit Begründung – „Übernehmen“ weist sofort zu.",
        "Oben in Schritt ② „Prüfen“ sehen Sie Sperren und Warnungen. Sperren müssen behoben werden, Warnungen nur bestätigt.",
        "Schritt ③ „Veröffentlichen“ friert den Entwurf als neue Version ein. Erst dann sehen Mitarbeitende die Änderungen.",
      ],
      tips: [
        "Alle Änderungen landen zunächst im Entwurf – Mitarbeitende sehen weiterhin die letzte veröffentlichte Version.",
        "Gelber Rahmen = geändert gegenüber der letzten Veröffentlichung.",
        "Ansicht, Zeitraum und Filter stehen in der Adresse – der Link lässt sich weitergeben.",
        "„+ Saal-Programm / Bedarf“ legt OP-Zeit und benötigte Dienste an; „Vorlage anwenden“ füllt mehrere Tage auf einmal.",
      ],
      terms: ["Lücke", "Bedarf", "OP-Zeit", "Dienstzeit", "Entwurf", "Veröffentlichung", "Sperre", "Warnung", "Ungeklärt"],
    },
  },
  {
    prefix: "/disposition",
    help: {
      title: "Anträge & Anweisungen",
      purpose: "Anträge der Mitarbeitenden entscheiden und Dienstanweisungen mit Lesebestätigung verteilen.",
      steps: [
        "Antrag lesen, optional einen Kommentar für die Person eintragen.",
        "„Genehmigen“ oder „Ablehnen“. Eigene Anträge kann man nicht selbst entscheiden (Vier-Augen-Prinzip).",
        "Genehmigte Tausche werden im Entwurf ausgeführt – sichtbar für alle erst nach dem nächsten Veröffentlichen.",
        "Unter „Dienstanweisungen“ eine Anweisung an alle, eine Berufsgruppe oder einen Standort richten und den Lesestatus verfolgen.",
      ],
      tips: ["Vertrauliche Abwesenheitsgründe sind hier bewusst nicht sichtbar – nur im HR-Tresor."],
      terms: ["Antrag", "Vier-Augen-Prinzip", "Entwurf", "Dienstanweisung"],
    },
  },
  {
    prefix: "/mein-bereich",
    help: {
      title: "Mein Bereich",
      purpose: "Ihre persönliche Sicht: eigene Dienste, Anträge und Dienstanweisungen – optimiert fürs Smartphone.",
      steps: [
        "„Mein Plan“ zeigt nur verbindliche Dienste aus der zuletzt veröffentlichten Version.",
        "„Anträge & Tausch“: Wunsch, Urlaub, Verfügbarkeit oder Diensttausch beantragen. Ein Antrag ändert den Plan erst nach Genehmigung.",
        "„Dienstanweisungen“: ungelesene Anweisungen lesen und mit „Gelesen & verstanden“ bestätigen.",
        "Über die Kachel „Zeiterfassung“ oben stempeln Sie mit einem Tipp.",
      ],
      tips: ["Der Schalter „Smartphone-Vorschau“ zeigt die Seite in Handybreite (nur für Präsentationen)."],
      terms: ["Veröffentlichung", "Antrag", "Dienstanweisung"],
    },
  },
  {
    prefix: "/zeiterfassung",
    help: {
      title: "Zeiterfassung",
      purpose: "Arbeitszeit per Tipp stempeln und fehlerhafte Stempel über einen Korrekturantrag berichtigen lassen.",
      steps: [
        "Es erscheint immer nur der gerade passende Knopf: Kommen → Pause starten / Gehen → Pause beenden.",
        "Falscher oder fehlender Stempel? Am Stempel „Korrektur beantragen“ bzw. „Fehlenden Stempel nachmelden“ – mit Begründung.",
        "Eine zweite Person prüft unter „Prüfung & Freigabe“ und genehmigt oder lehnt ab.",
      ],
      tips: [
        "Rohstempel werden nie verändert. Genehmigte Korrekturen stehen daneben, der Originalstempel bleibt sichtbar.",
        "Es gibt keine automatischen Pausenabzüge oder Rundungen – gerechnet wird nur mit dem, was gestempelt wurde.",
      ],
      terms: ["Rohstempel", "Korrekturantrag", "Vier-Augen-Prinzip"],
    },
  },
  {
    prefix: "/live-auswertung",
    help: {
      title: "Live & Auswertung",
      purpose: "Wer ist heute wo im Dienst – und wie viele Stunden wurden geplant und tatsächlich geleistet?",
      steps: [
        "„Live-Übersicht“: je Standort und Saal die heutige Besetzung laut veröffentlichtem Plan und der Stempelstatus.",
        "„Jetzt aktualisieren“ lädt neu; optional automatisch alle 60 Sekunden.",
        "„Auswertungen“: Woche oder Monat wählen, nach Standort filtern, als CSV für Excel exportieren.",
      ],
      tips: ["Jede Zahl nennt ihre Quelle. Fehlen Grenzwerte, wird nichts bewertet oder gekappt."],
      terms: ["Veröffentlichung", "Rohstempel", "Ungeklärt"],
    },
  },
  {
    prefix: "/stammdaten",
    help: {
      title: "Stammdaten",
      purpose: "Standorte, Säle und Personal einsehen, Rechte verwalten und sensible Personaldaten geschützt öffnen.",
      steps: [
        "„Säle & Personal“: wer gehört wohin, mit welchen Qualifikationen.",
        "„Rechte & Rollen“: Rechte je Person an- oder abschalten; „Vorlage“ setzt auf die Rollenvorlage zurück.",
        "„Sensible Personaldaten“: nur mit Recht und Zweitpasswort, sperrt sich nach 10 Minuten selbst.",
      ],
      tips: ["Mindestens eine aktive Person behält immer das Recht, Rechte zu verwalten."],
      terms: ["Rolle", "Recht", "HR-Tresor"],
    },
  },
  {
    prefix: "/einrichtung",
    help: {
      title: "Einrichtung & Import",
      purpose: "Praxis in fünf Schritten einrichten oder Bestandsdaten per Excel übernehmen.",
      steps: [
        "„Ersteinrichtung“: Standorte → Säle → Personen → Konten & Rechte → Vorlagen. Grün = erledigt.",
        "„Excel-Import“: Vorlage herunterladen und ausfüllen.",
        "Datei hochladen und zuerst „Prüfen“ – es wird noch nichts gespeichert, Sie sehen einen Prüfbericht.",
        "Passt alles, „Übernehmen“: gültige neue Zeilen werden angelegt.",
      ],
      tips: ["Es werden nur neue Datensätze angelegt. Vorhandenes wird nie überschrieben."],
      terms: ["Vorlage", "Bedarf"],
    },
  },
  {
    prefix: "/systemgrenzen",
    help: {
      title: "Systemgrenzen",
      purpose: "Ehrliche Liste: was die Software (noch) nicht kann und welche Regeln fachlich noch ungeklärt sind.",
      steps: ["„Nicht enthalten“ – Funktionen, die bewusst fehlen.", "„Ungeklärt“ – Regeln ohne festgelegten Grenzwert. Sie werden nicht geprüft, bis jemand den Wert festlegt."],
      terms: ["Ungeklärt"],
    },
  },
  {
    prefix: "/",
    help: {
      title: "Übersicht",
      purpose: "Ihr Startpunkt: Was ist heute zu erledigen und wie steht die laufende Woche?",
      steps: [
        "„Als Nächstes zu tun“ listet offene Aufgaben in sinnvoller Reihenfolge – ein Klick führt direkt dorthin.",
        "Die Kennzahlen darunter zeigen den Stand der Woche.",
        "Offene Lücken unten anklicken springt in die Tagesansicht des Dienstplans.",
      ],
      tips: ["Links in der Navigation sehen Sie nur Bereiche, für die Sie Rechte haben."],
      terms: ["Lücke", "Entwurf", "Veröffentlichung"],
    },
  },
];

export function helpFor(pathname: string): PageHelp {
  const hit = HELP.find((h) => (h.prefix === "/" ? pathname === "/" : pathname === h.prefix || pathname.startsWith(`${h.prefix}/`)));
  return hit?.help ?? HELP[HELP.length - 1].help;
}

/** Begriffe der Fachsprache – einheitlich in der ganzen Anwendung */
export const GLOSSARY: { term: string; text: string }[] = [
  { term: "Bedarf", text: "Ein benötigter Dienst in einem Saal an einem Tag, mit eigener Dienstzeit, Berufsgruppe und ggf. Qualifikation." },
  { term: "Lücke", text: "Ein Bedarf, dem (noch) niemand zugewiesen ist. Lücken bleiben immer sichtbar und werden nie still entfernt." },
  { term: "OP-Zeit", text: "Die Zeit, in der im Saal operiert wird (Saal-Programm). Nicht dasselbe wie die Dienstzeit des Personals." },
  { term: "Dienstzeit", text: "Beginn und Ende des Dienstes einer Person – meist etwas länger als die OP-Zeit (Vor- und Nachbereitung)." },
  { term: "Entwurf", text: "Arbeitsstand des Plans. Nur für Planende sichtbar; Änderungen wirken erst nach dem Veröffentlichen." },
  { term: "Veröffentlichung", text: "Eingefrorene, nummerierte Planversion (v1.0, v1.1 …). Mitarbeitende sehen immer die letzte Veröffentlichung." },
  { term: "Sperre", text: "Regelverstoß, der eine Zuweisung bzw. das Veröffentlichen verhindert (z. B. fehlende Qualifikation)." },
  { term: "Warnung", text: "Hinweis auf einen möglichen Konflikt. Darf nach bewusster Bestätigung trotzdem zugewiesen werden." },
  { term: "Ungeklärt", text: "Regel ohne festgelegten Grenzwert. Sie wird nicht geprüft – es werden keine Werte erfunden." },
  { term: "Antrag", text: "Wunsch, Urlaub, Verfügbarkeit oder Diensttausch. Ändert den Plan erst, wenn er genehmigt wurde." },
  { term: "Dienstanweisung", text: "Verbindliche Mitteilung an Personen, Berufsgruppen oder Standorte – mit Lesebestätigung." },
  { term: "Rohstempel", text: "Jeder Tipp auf der Stempeluhr. Wird mit Serverzeit gespeichert und nie verändert oder gelöscht." },
  { term: "Korrekturantrag", text: "Antrag, einen Stempel zu berichtigen oder nachzutragen. Der Rohstempel bleibt erhalten." },
  { term: "Vier-Augen-Prinzip", text: "Wer etwas beantragt, darf es nicht selbst genehmigen – eine zweite Person muss entscheiden." },
  { term: "Vorlage", text: "Gespeichertes Saal-Programm mit Bedarfen, das sich auf weitere Tage anwenden lässt." },
  { term: "Rolle", text: "Berufliche Rolle (z. B. Pflegeleitung). Sie bestimmt die Vorgabe der Rechte." },
  { term: "Recht", text: "Einzelne Berechtigung (z. B. „Plan bearbeiten“). Kann je Person von der Rollenvorlage abweichen." },
  { term: "HR-Tresor", text: "Geschützter Bereich für sensible Personaldaten – nur mit Recht und zusätzlichem Zweitpasswort." },
];
