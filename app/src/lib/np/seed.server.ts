// Ausgangsdaten der NaPraM-Vorschau aus DPL NaPraM. aktuell (1).xlsx (November & Dezember 2026)
// sowie Anfangszeiten Pflege · NaPraM (PDF) mit Regel „Endzeiten = OP-Tag Ende“.
import type { Row } from "./basis.server";
import {
  PLAN_ABWESENHEITEN,
  PLAN_ANWEISUNGEN,
  PLAN_BEDARFE,
  PLAN_EINSAETZE,
  PLAN_PERSONEN,
  PLAN_PROGRAMME,
  PLAN_SAELE,
  PLAN_STANDORTE,
  PLAN_VERFUEGBARKEIT,
  PLAN_VORLAGEN,
} from "./plan-daten.server";

export const PLANUNGS_TABELLEN = [
  "np_personen",
  "np_standorte",
  "np_saele",
  "np_programme",
  "np_bedarfe",
  "np_einsaetze",
  "np_verfuegbarkeit",
  "np_abwesenheiten",
  "np_wuensche",
  "np_anweisungen",
  "np_lesebest",
  "np_kommentare",
  "np_versionen",
  "np_antraege",
  "np_stempel",
  "np_korrekturen",
  "np_meldungen",
  "np_protokoll",
  "np_regeln",
  "np_vorlagen",
  "np_importe",
] as const;

export function demoKonten(erstellt: string): Row[] {
  const k = (id: string, login: string, name: string, rollen: string[], person_id: string | null, beschreibung: string) => ({
    id,
    login,
    name,
    rollen: JSON.stringify(rollen),
    bereich: "alle",
    person_id,
    beschreibung,
    pw_hash: null,
    pw_salt: null,
    aktiv: 1,
    erstellt,
  });
  const verwaltung = [
    k("k-dispo-pflege", "dispo.pflege", "Disposition Pflegeverwaltung", ["dispo", "freigabe"], null, "Plant, prüft und veröffentlicht"),
    k("k-dispo-aerzte", "dispo.aerzte", "Disposition Ärzteverwaltung", ["dispo", "freigabe"], null, "Plant, prüft und veröffentlicht"),
    k("k-zeit", "zeit", "Zeitprüfung und Personalverwaltung", ["zeit", "personal"], null, "Gibt Arbeitszeiten frei, sieht Kennzeichnungszusätze"),
    k("k-admin", "admin", "Technische Administration", ["admin"], null, "Konten, Funktionen, Sicherung"),
  ];
  const mitarbeitende = PLAN_PERSONEN.map((p) =>
    k(`k-${p.id}`, String(p.kuerzel).toLowerCase(), String(p.name), ["mitarbeit"], String(p.id), String(p.bezeichnung)),
  );
  return [...verwaltung, ...mitarbeitende];
}

export function demoDaten(jetztIso: string): Record<string, Row[]> {
  const einsaetze = PLAN_EINSAETZE.map((e) => ({ ...e, geaendert: jetztIso }));
  return {
    np_personen: PLAN_PERSONEN,
    np_standorte: PLAN_STANDORTE,
    np_saele: PLAN_SAELE,
    np_programme: PLAN_PROGRAMME,
    np_bedarfe: PLAN_BEDARFE,
    np_einsaetze: einsaetze,
    np_verfuegbarkeit: PLAN_VERFUEGBARKEIT,
    np_abwesenheiten: PLAN_ABWESENHEITEN,
    np_wuensche: [],
    np_anweisungen: PLAN_ANWEISUNGEN,
    np_lesebest: [],
    np_kommentare: [],
    np_antraege: [],
    np_stempel: [],
    np_korrekturen: [],
    np_vorlagen: PLAN_VORLAGEN,
  };
}
