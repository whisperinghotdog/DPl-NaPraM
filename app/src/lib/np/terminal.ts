// Planungsterminal: einfache, fehlertolerante deutsche Sätze für die Disposition.
// Reihenfolge, Groß- und Kleinschreibung, Füllwörter und kleine Tippfehler sind egal.
// Unklares wird nie geraten ausgeführt: Es kommt eine Rückfrage mit Vorschlag.
// Datum: 17.nov (aktuelles Kalenderjahr) oder 17.11.2027 (anderes Jahr).

import { abdeckung } from "./pruefungen";
import {
  ROLLE_TEXT,
  datumLang,
  datumTerminal,
  einsatzZeitText,
  istGueltigesDatum,
  opTagZeiten,
  passtAufRolle,
  pflegeAnfangszeit,
  tagVerschieben,
  zeitspanne,
  type BedarfRolle,
  type Einsatz,
  type Person,
  type Planungsdaten,
  type Saal,
} from "./typen";

type Zeit = { start: string; ende: string | null };

export type ZeilenArt = "eingabe" | "ok" | "fehler" | "hinweis" | "info" | "hilfe" | "vorschlag";
export interface Zeile {
  art: ZeilenArt;
  text: string;
  code?: string;
}

export type TerminalAktion =
  | { typ: "einsatzSpeichern"; einsatz: Record<string, unknown>; alt: Einsatz | null; beschreibung: string }
  | { typ: "einsatzEntfernen"; id: string; version: number; beschreibung: string }
  | { typ: "programmSpeichern"; programm: Record<string, unknown>; beschreibung: string };

export interface Ergebnis {
  zeilen: Zeile[];
  aktion?: TerminalAktion;
  ansicht?: { datum?: string; standortId?: string; filter?: string };
  markiert?: string[];
  steuerung?: "leeren" | "rueckgaengig" | "zuruecksetzen";
}

export const DATUMSFORMAT_HINWEIS =
  "Tag: 17.nov (dieses Jahr, Monat mit drei Buchstaben) oder 17.11.2027 (anderes Jahr). Auch „heute“ und „morgen“ gehen.";

const pad = (n: number) => String(n).padStart(2, "0");
const hat = <T extends object>(obj: T, key: string) => Object.prototype.hasOwnProperty.call(obj, key);

type Befehl = "hilfe" | "zeige" | "bedarf" | "plane" | "entferne" | "dienst" | "ende" | "rueckgaengig" | "zuruecksetzen" | "personen" | "saele" | "leeren";

const VERBEN: Record<string, Befehl> = {
  hilfe: "hilfe", "?": "hilfe", help: "hilfe", anleitung: "hilfe", befehle: "hilfe",
  zeige: "zeige", zeig: "zeige", zeigen: "zeige", anzeigen: "zeige", gehe: "zeige", geh: "zeige", "öffne": "zeige", oeffne: "zeige",
  wer: "zeige", wo: "zeige", "übersicht": "zeige", uebersicht: "zeige", ansicht: "zeige",
  bedarf: "bedarf", anlegen: "bedarf", lege: "bedarf", leg: "bedarf",
  plane: "plane", planen: "plane", einplanen: "plane", einteilen: "plane", teile: "plane", teil: "plane", eintragen: "plane",
  trage: "plane", trag: "plane", setze: "plane", setz: "plane", besetze: "plane", besetzen: "plane",
  entferne: "entferne", entfernen: "entferne", austragen: "entferne", streiche: "entferne", streichen: "entferne",
  "lösche": "entferne", loesche: "entferne", "löschen": "entferne", loeschen: "entferne", raus: "entferne", rausnehmen: "entferne",
  nimm: "entferne", abmelden: "entferne",
  dienst: "dienst", dienstzeit: "dienst", zeit: "dienst", uhrzeit: "dienst", arbeitszeit: "dienst", "ändere": "dienst",
  aendere: "dienst", "ändern": "dienst", aendern: "dienst", verschiebe: "dienst", verschieben: "dienst", korrigiere: "dienst",
  korrigieren: "dienst",
  ende: "ende", endet: "ende", dienstende: "ende", schluss: "ende", feierabend: "ende",
  "rückgängig": "rueckgaengig", rueckgaengig: "rueckgaengig", undo: "rueckgaengig", "zurück": "rueckgaengig",
  zurueck: "rueckgaengig", widerrufen: "rueckgaengig", ups: "rueckgaengig", hoppla: "rueckgaengig",
  "zurücksetzen": "zuruecksetzen", zuruecksetzen: "zuruecksetzen", reset: "zuruecksetzen", neustart: "zuruecksetzen",
  personen: "personen", namen: "personen", leute: "personen", team: "personen", mitarbeitende: "personen",
  "säle": "saele", saele: "saele", "räume": "saele", raeume: "saele",
  leeren: "leeren", clear: "leeren",
};

const FUELLWOERTER = new Set([
  "am", "an", "im", "in", "ins", "den", "dem", "der", "die", "das", "des", "von", "vom", "bis", "uhr", "auf", "aus", "ein",
  "für", "fuer", "bitte", "und", "mit", "zum", "zur", "platz", "als", "ist", "sind", "wird", "werden", "soll", "sollen",
  "frau", "herr", "dr", "dr.", "noch", "mal", "doch", "eine", "einen", "einem", "neu", "neue", "neuen", "neuer", "nach",
  "beim", "bei", "um", "ab", "saal", "op", "dort", "da", "hier", "heraus", "herein", "eingeteilt", "eingeplant", "hat",
  "haben", "ich", "möchte", "moechte", "will", "kann", "es", "sie", "er", "tag", "datum", "danke", "jetzt", "auch", "gerne",
]);

const MONATE: Record<string, number> = {
  jan: 1, feb: 2, "mär": 3, mar: 3, mrz: 3, mae: 3, apr: 4, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dez: 12,
};

const ROLLEN: Record<string, BedarfRolle> = {
  arzt: "arzt", "ärztin": "arzt", aerztin: "arzt", arztplatz: "arzt", doktor: "arzt",
  pflege: "pflege", pflegekraft: "pflege", pflegeplatz: "pflege", pfleger: "pflege", pflegerin: "pflege",
  aufwachraum: "awr",
};

export const HILFE: Zeile[] = [
  { art: "info", text: "Schreiben Sie einfach, was passieren soll. Reihenfolge, Groß- und Kleinschreibung sind egal." },
  { art: "info", text: DATUMSFORMAT_HINWEIS },
  { art: "info", text: "Ohne Uhrzeit nutzt das Terminal automatisch die Anfangszeiten Pflege laut Dokument und als Ende das OP-Tagesende." },
  { art: "hilfe", text: "Einplanen (Zeit automatisch aus Standort & OP-Ende)", code: "IrLue am 17.nov in OCM OP 1 einplanen" },
  { art: "hilfe", text: "Einplanen mit eigener Uhrzeit", code: "LaWei am 18.nov in Impl OP 1/2 von 06:15 bis 13:30 Uhr einplanen" },
  { art: "hilfe", text: "Studierende zusätzlich einplanen", code: "FlWie am 17.nov in LMC OP 1 zusätzlich einplanen" },
  { art: "hilfe", text: "Austragen (Platz bleibt als „Unbesetzt“ stehen)", code: "LeLin am 17.nov in OCM OP 2 austragen" },
  { art: "hilfe", text: "Dienstende eintragen", code: "Ende für LeLin am 17.nov in OCM OP 2 um 15:00" },
  { art: "hilfe", text: "Neuen Bedarf anlegen", code: "Neuer Bedarf am 28.nov in Gilching von 8 bis 14 Uhr" },
  { art: "hilfe", text: "Tag oder Standort anzeigen", code: "Zeige 17.nov LMC" },
  { art: "hilfe", text: "Wo ist eine Person eingeplant?", code: "Wo ist IrLue" },
  { art: "hilfe", text: "Kürzel und Säle auflisten", code: "personen" },
  { art: "hilfe", text: "Letzte Terminal-Änderung zurücknehmen", code: "rückgängig" },
  { art: "hilfe", text: "Plandaten neu laden (mit Rückfrage)", code: "zurücksetzen" },
  { art: "info", text: "Ein- und ausblenden: Shift + P P, Terminal-Symbol oder Escape. Pfeil nach oben holt frühere Eingaben." },
];

export function normalisiere(roh: string): string {
  return roh
    .toLowerCase()
    .replace(/[\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/[,;!]/g, " ")
    .replace(/(\S)\?/g, "$1 ")
    .replace(/(ende\s+offen|offenes\s+ende|open\s+end|bis\s+op-?ende)/g, "offen")
    .replace(/\bocm\s*(?:op\s*)?[-.]?\s*([123])\b/g, "ocmop$1")
    .replace(/\b(?:implaneo|impl)\s*(?:op\s*)?(?:1\s*\/\s*2|12|[12])\b/g, "impl12")
    .replace(/\b(?:implaneo|impl)\s*(?:op\s*)?(?:3\s*\/\s*4|34|[34])\b/g, "impl34")
    .replace(/\blmc\s*(?:op\s*)?[-.]?\s*([12])\b/g, "lmc$1")
    .replace(/\bjaws\s*&\s*faces\b|\bjaws\b|\bstelzle\b/g, "artedent")
    .replace(/\bdermatologie(?:\s+am\s+sendlinger\s+tor)?\b|\bmunichdent\b/g, "derma")
    .replace(/\bdr\.?\s*kleeberger\b|\blist\b/g, "kleeberger")
    .replace(/\bmvz\s+engelschalk\b|\bbuchberger\b|\bdesmytt[eé]re\b/g, "engelschalk")
    .replace(/\buro-?bbm\b|\bästhetik\s+am\s+isartor\b|\baesthetik\s+am\s+isartor\b|\bisartor\b/g, "bbm")
    .replace(/\bpraxis\s+schubert\b/g, "schubert")
    .replace(/\beinsteins?tr(?:asse|aße|\.)?\b/g, "einstein")
    .replace(/\bsmile\s+forever\b/g, "smile")
    .replace(/\bpraxisklinik\s+gilching\b/g, "gilching")
    .replace(/\btrue\s+(?:ä|ae)sthetics\b/g, "true")
    .replace(/\bzusatztag\b/g, "zusatz")
    .replace(/\bke-har\b/g, "kehar")
    .replace(/\bop\s*[-.]?\s*(\d)\b/g, "op$1")
    .replace(/\bsaal\s+([a-z])\b/g, "saal$1")
    .replace(/\bzus(ä|ae)tzlich\b/g, "zusaetzlich")
    .replace(/\b(\d{1,2})\.?\s+(jan|feb|mär|maer|mar|mrz|apr|mai|jun|jul|aug|sep|okt|nov|dez)([a-zäöü]*)\.?/g, "$1.$2$3")
    .replace(/\buhr\b/g, " ")
    .replace(/(\d{1,2}(?:[:.]\d{2})?)\s*(?:-|bis)\s*(\d{1,2}(?:[:.]\d{2})?|offen)\b/g, "$1-$2")
    .replace(/\bab\s+(\d{1,2}(?:[:.]\d{2})?)\b(?!\s*(?:-|[:.]\d))/g, "$1-offen")
    .replace(/(\d{1,2}(?:[:.]\d{2})?)\s+offen\b/g, "$1-offen")
    .replace(/\s+/g, " ")
    .trim();
}

function datumAusToken(tok: string, heute: string): string | "ungueltig" | null {
  if (tok === "heute") return heute;
  if (tok === "morgen") return tagVerschieben(heute, 1);
  if (tok === "übermorgen" || tok === "uebermorgen") return tagVerschieben(heute, 2);
  const jahr = Number(heute.slice(0, 4));
  const pruefe = (y: number, m: number, d: number) => {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    return istGueltigesDatum(iso) ? iso : "ungueltig";
  };
  let m = /^(\d{1,2})\.([a-zäöü]{3,})\.?$/.exec(tok);
  if (m) {
    const key = m[2].startsWith("mae") ? "mae" : m[2].slice(0, 3);
    return hat(MONATE, key) ? pruefe(jahr, MONATE[key], Number(m[1])) : "ungueltig";
  }
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(tok);
  if (m) return pruefe(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(tok);
  if (m && Number(m[2]) <= 12) return pruefe(jahr, Number(m[2]), Number(m[1]));
  if (/^\d{1,2}\.[a-zäöü]/.test(tok)) return "ungueltig";
  return null;
}

function parseUhr(t: string): string | null {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] ? Number(m[2]) : 0;
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}

function parseZeitraum(token: string): Zeit | null {
  const m = /^(\d{1,2}(?:[:.]\d{2})?)-(\d{1,2}(?:[:.]\d{2})?|offen)$/.exec(token);
  if (!m) return null;
  const start = parseUhr(m[1]);
  if (!start) return null;
  if (m[2] === "offen") return { start, ende: null };
  const ende = parseUhr(m[2]);
  if (!ende || ende <= start) return null;
  return { start, ende };
}

function abstand(a: string, b: string): number {
  if (a === b) return 0;
  const z = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let v = z[0];
    z[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = z[j];
      z[j] = Math.min(z[j] + 1, z[j - 1] + 1, v + (a[i - 1] === b[j - 1] ? 0 : 1));
      v = t;
    }
  }
  return z[b.length];
}
const toleranz = (w: string) => (w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0);
const namensTeile = (p: Person) => p.name.toLowerCase().replace(/^dr\.\s*/, "").split(" ");

interface Teile {
  verb: Befehl | null;
  verbWort: string | null;
  datum: string | null;
  saal: Saal | null;
  rolle: BedarfRolle | null;
  zeit: Zeit | null;
  uhr: string | null;
  standort: string | null;
  personen: Person[];
  zusaetzlich: boolean;
  unbekannt: string[];
  fehler: string[];
  korrekturen: string[];
}

function zerlege(tokens: string[], d: Planungsdaten, heute: string): Teile {
  const t: Teile = {
    verb: null, verbWort: null, datum: null, saal: null, rolle: null, zeit: null, uhr: null, standort: null, personen: [],
    zusaetzlich: false, unbekannt: [], fehler: [], korrekturen: [],
  };
  const merke = (p: Person) => {
    if (!t.personen.includes(p)) t.personen.push(p);
  };
  const standortWoerter: Record<string, string> = {
    alle: "alle",
    ocm: "st-ocm",
    lmc: "st-lmc",
    implaneo: "st-implaneo",
    impl: "st-implaneo",
  };
  for (const s of d.standorte) {
    const w = s.name.toLowerCase().trim();
    standortWoerter[w] = s.id;
    const erstesWort = w.split(/[\s/]+/)[0];
    if (erstesWort && erstesWort.length >= 3) standortWoerter[erstesWort] = s.id;
  }
  for (const tok of tokens) {
    if (!tok) continue;
    const punktZeit = /^(\d{1,2})\.(\d{2})$/.exec(tok);
    if (/^\d{1,2}:\d{2}$/.test(tok) || (punktZeit && Number(punktZeit[2]) > 12)) {
      const u = parseUhr(tok);
      if (u) t.uhr = u;
      else t.fehler.push(`Die Uhrzeit „${tok}“ gibt es nicht.`);
      continue;
    }
    const dt = datumAusToken(tok, heute);
    if (dt === "ungueltig") {
      t.fehler.push(`Den Tag „${tok}“ habe ich nicht verstanden. ${DATUMSFORMAT_HINWEIS}`);
      continue;
    }
    if (dt) {
      t.datum = dt;
      continue;
    }
    if (/^\d{1,2}([:.]\d{2})?-/.test(tok)) {
      const zr = parseZeitraum(tok);
      if (zr) t.zeit = zr;
      else t.fehler.push(`Die Zeit „${tok}“ habe ich nicht verstanden. Bitte so: „von 7:30 bis 14 Uhr“. Das Ende muss nach dem Beginn liegen.`);
      continue;
    }
    if (/^\d{1,2}$/.test(tok) && Number(tok) <= 23) {
      t.uhr = `${pad(Number(tok))}:00`;
      continue;
    }
    if (tok === "zusaetzlich") {
      t.zusaetzlich = true;
      continue;
    }
    const saal = d.saele.find((s) => s.kuerzel === tok);
    if (saal) {
      t.saal = saal;
      continue;
    }
    if (/^op\d$/.test(tok) || /^saal[a-z]$/.test(tok)) {
      t.fehler.push(`Den Saal „${tok.toUpperCase()}“ gibt es nicht. „säle“ zeigt alle Säle.`);
      continue;
    }
    if (hat(ROLLEN, tok)) {
      t.rolle = ROLLEN[tok];
      continue;
    }
    if (hat(standortWoerter, tok)) {
      t.standort = standortWoerter[tok];
      continue;
    }
    if (hat(VERBEN, tok)) {
      if (!t.verb) {
        t.verb = VERBEN[tok];
        t.verbWort = tok;
      }
      continue;
    }
    if (FUELLWOERTER.has(tok)) continue;
    const exakt = d.personen.filter((p) => namensTeile(p).includes(tok));
    if (exakt.length) {
      exakt.forEach(merke);
      continue;
    }
    const tol = toleranz(tok);
    if (tol > 0) {
      const verb = Object.keys(VERBEN).find((v) => v.length >= 4 && abstand(tok, v) <= tol);
      if (verb) {
        if (!t.verb) {
          t.verb = VERBEN[verb];
          t.verbWort = verb;
        }
        t.korrekturen.push(`„${tok}“ als „${verb}“ verstanden.`);
        continue;
      }
    }
    if (tok.length >= 3) {
      const naehe = d.personen.filter((p) => namensTeile(p).some((n) => abstand(tok, n) <= Math.max(1, toleranz(n))));
      if (naehe.length === 1) {
        merke(naehe[0]);
        t.korrekturen.push(`„${tok}“ als ${naehe[0].name} verstanden.`);
        continue;
      }
    }
    t.unbekannt.push(tok);
  }
  if ((t.verbWort === "trage" || t.verbWort === "trag") && (tokens.includes("aus") || tokens.includes("raus"))) t.verb = "entferne";
  if (t.verb === "dienst" && t.uhr && !t.zeit && tokens.some((w) => w === "ende" || w === "endet")) t.verb = "ende";
  return t;
}

const ok = (text: string): Zeile => ({ art: "ok", text });
const info = (text: string): Zeile => ({ art: "info", text });
const vorschlag = (label: string, code: string): Zeile => ({ art: "vorschlag", text: label, code });
const frage = (text: string, ...v: Zeile[]): Ergebnis => ({ zeilen: [{ art: "fehler", text }, ...v] });
const vorname = (p: Person) => p.name.replace(/^Dr\.\s*/, "").split(" ")[0];

function satz(verb: Befehl, t: Teile, heute: string, extra: Partial<Teile> = {}): string {
  const x = { ...t, ...extra };
  const jahr = Number(heute.slice(0, 4));
  const w: string[] = [];
  const p = x.personen[0];
  if (verb === "bedarf") w.push("Neuer Bedarf");
  if (verb === "ende") w.push("Ende für");
  if (verb === "dienst") w.push("Dienstzeit");
  if (verb === "zeige") w.push("Zeige");
  if (p) w.push(vorname(p));
  if (x.datum) w.push(`am ${datumTerminal(x.datum, jahr)}`);
  if (x.saal) w.push(`in ${x.saal.name === "Aufwachraum" ? "AWR" : x.saal.name}`);
  if (x.rolle) w.push(x.rolle === "arzt" ? "Arztplatz" : x.rolle === "pflege" ? "Pflegeplatz" : "Aufwachraum");
  if (x.zeit) w.push(x.zeit.ende ? `von ${x.zeit.start} bis ${x.zeit.ende} Uhr` : `ab ${x.zeit.start}`);
  if (verb === "ende" && x.uhr) w.push(`um ${x.uhr}`);
  if (x.zusaetzlich) w.push("zusätzlich");
  if (verb === "plane") w.push("einplanen");
  if (verb === "entferne") w.push("austragen");
  return `${w.join(" ")} `;
}

function ortText(d: Planungsdaten, e: { standort_id: string; saal_id: string | null }) {
  const st = d.standorte.find((s) => s.id === e.standort_id)?.name ?? "";
  const sa = e.saal_id ? d.saele.find((s) => s.id === e.saal_id)?.name : null;
  return sa ? `${sa}, ${st}` : st;
}

function hatFreienPlatz(d: Planungsdaten, b: Planungsdaten["bedarfe"][number]) {
  return abdeckung(d, b).unbesetzt > 0;
}

function findeBesetzten(t: Teile, verb: Befehl, d: Planungsdaten, heute: string): { e: Einsatz } | { erg: Ergebnis } {
  const p = t.personen[0] ?? null;
  if (!t.datum) {
    const tage = p ? Array.from(new Set(d.einsaetze.filter((e) => e.person_id === p.id).map((e) => e.datum))).sort().slice(0, 4) : [];
    return { erg: frage("An welchem Tag?", ...tage.map((x) => vorschlag(`${datumLang(x)} übernehmen`, satz(verb, t, heute, { datum: x })))) };
  }
  const datum = t.datum;
  let treffer = d.einsaetze.filter((e) => e.datum === datum && (!t.saal || e.saal_id === t.saal.id));
  if (p) treffer = treffer.filter((e) => e.person_id === p.id);
  if (t.rolle) treffer = treffer.filter((e) => d.bedarfe.find((b) => b.id === e.bedarf_id)?.rolle === t.rolle);
  if (!p && !(t.saal && t.rolle)) return { erg: frage("Wen meinen Sie? Bitte einen Namen nennen, oder Saal und Platz (Arzt oder Pflege).") };
  if (!treffer.length) return { erg: frage(`${p ? p.name : "Dort"} ist am ${datumLang(datum)}${t.saal ? ` in ${t.saal.name}` : ""} niemand passend eingeplant.`) };
  if (treffer.length > 1) {
    return {
      erg: frage(
        "Das ist nicht eindeutig. Welcher Einsatz?",
        ...treffer.slice(0, 5).map((e) => {
          const pp = d.personen.find((x) => x.id === e.person_id);
          const saal = d.saele.find((s) => s.id === e.saal_id) ?? null;
          return vorschlag(`${pp?.name}, ${ortText(d, e)}`, satz(verb, t, heute, { personen: pp ? [pp] : [], saal }));
        }),
      ),
    };
  }
  return { e: treffer[0] };
}

function zeige(t: Teile, d: Planungsdaten): Ergebnis {
  const p = t.personen[0] ?? null;
  if (p) {
    const liste = d.einsaetze.filter((e) => e.person_id === p.id && (!t.datum || e.datum === t.datum)).sort((a, b) => (a.datum < b.datum ? -1 : 1));
    if (!liste.length) return { zeilen: [info(`${p.name} ist ${t.datum ? `am ${datumLang(t.datum)} ` : ""}nirgends eingeplant.`)] };
    const ziel = t.datum ?? liste[0].datum;
    return {
      zeilen: [ok(`${p.name} ist eingeplant:`), ...liste.slice(0, 25).map((e) => info(`${datumLang(e.datum)}: ${ortText(d, e)}, ${einsatzZeitText(e)}`))],
      ansicht: { datum: ziel, standortId: liste[0].standort_id },
      markiert: liste.filter((e) => e.datum === ziel).map((e) => e.id),
    };
  }
  const standort = t.standort ?? (t.saal ? t.saal.standort_id : null);
  if (!t.datum && !standort) return frage("Was soll ich zeigen? Bitte einen Tag oder Standort nennen.", vorschlag("Beispiel übernehmen", "Zeige 18.nov"));
  const zeilen: Zeile[] = [ok(`Ansicht: ${[t.datum ? datumLang(t.datum) : null, standort ? (standort === "alle" ? "Alle Standorte" : d.standorte.find((s) => s.id === standort)?.name) : null].filter(Boolean).join(", ")}.`)];
  let markiert: string[] | undefined;
  if (t.saal && t.datum) {
    const es = d.einsaetze.filter((e) => e.datum === t.datum && e.saal_id === t.saal?.id);
    markiert = es.map((e) => e.id);
    for (const b of d.bedarfe.filter((x) => x.datum === t.datum && x.saal_id === t.saal?.id)) {
      const namen = es.filter((e) => e.bedarf_id === b.id).map((e) => `${d.personen.find((p2) => p2.id === e.person_id)?.name} (${einsatzZeitText(e)})`);
      zeilen.push(info(`${ROLLE_TEXT[b.rolle]} ${zeitspanne(b.start, b.ende)}: ${namen.length ? namen.join(", ") : "unbesetzt"}${namen.length < b.anzahl && namen.length ? `, ${b.anzahl - namen.length} offen` : ""}`));
    }
  }
  return { zeilen, ansicht: { datum: t.datum ?? undefined, filter: standort ?? undefined }, markiert };
}

function plane(t: Teile, d: Planungsdaten, heute: string): Ergebnis {
  const p = t.personen[0] ?? null;
  if (!p) return frage("Wen soll ich einplanen? „personen“ zeigt alle Kürzel.", vorschlag("Beispiel übernehmen", "IrLue am 17.nov in OCM OP 1 einplanen"));
  if (!p.aktiv) return frage(`${p.name} ist deaktiviert.`);
  if (!t.datum) return frage("An welchem Tag?", vorschlag("Eingabe übernehmen und Tag ergänzen", satz("plane", t, heute)));
  const datum = t.datum;
  const rolle: BedarfRolle = t.rolle ?? (t.saal?.kuerzel === "awr" ? "awr" : p.typ === "arzt" ? "arzt" : "pflege");
  if (!passtAufRolle(p.typ, rolle)) return frage(`${p.name} (${p.bezeichnung}) passt nicht auf den ${ROLLE_TEXT[rolle]}.`);
  if (!t.saal) {
    const frei = d.bedarfe.filter((b) => b.datum === datum && b.rolle === rolle && hatFreienPlatz(d, b));
    return frage(
      frei.length ? `In welchem Saal? Am ${datumLang(datum)} ist der ${ROLLE_TEXT[rolle]} hier noch frei:` : `In welchem Saal? Am ${datumLang(datum)} ist kein ${ROLLE_TEXT[rolle]} mehr frei.`,
      ...frei.slice(0, 6).map((b) => {
        const saal = d.saele.find((s) => s.id === b.saal_id) ?? null;
        return vorschlag(`${saal?.name ?? "Standort"} übernehmen`, satz("plane", t, heute, { saal }));
      }),
    );
  }
  const saal = t.saal;
  if (!t.zeit && t.uhr) {
    return frage(
      `Von ${t.uhr} bis wann? Ist das Ende bis OP-Ende offen, schreiben Sie „ab ${t.uhr}“.`,
      vorschlag("Eingabe übernehmen und Zeit ergänzen", satz("plane", t, heute)),
    );
  }
  const opZ = opTagZeiten(d, saal.id, datum);
  const autoStart = p.typ === "arzt" ? (opZ.op_start ?? "07:30") : pflegeAnfangszeit(d, saal.id, datum);
  const autoEnde = opZ.op_ende && opZ.op_ende > autoStart ? opZ.op_ende : null;
  const zeit: Zeit = t.zeit ?? { start: autoStart, ende: autoEnde };
  const autoHinweis = !t.zeit ? ` (automatisch laut Standort & OP-Tag-Ende)` : "";
  const einsatz = {
    person_id: p.id, datum, standort_id: saal.standort_id, saal_id: saal.id, taetigkeit: rolle === "awr" ? "awr" : "op",
    start: zeit.start, ende: zeit.ende, ende_art: zeit.ende ? "fest" : "offen_bis_op_ende", status: "geplant", abschnitte: [],
    bedarf_id: null as string | null,
  };
  if (t.zusaetzlich) {
    return {
      zeilen: [ok(`Wird zusätzlich eingeplant: ${p.name}, ${saal.name}, ${datumLang(datum)}, ${zeitspanne(zeit.start, zeit.ende)}${autoHinweis}. Schließt keinen Bedarfsplatz.`)],
      aktion: { typ: "einsatzSpeichern", einsatz, alt: null, beschreibung: `${p.name} zusätzlich eingeplant` },
      ansicht: { datum, standortId: saal.standort_id },
    };
  }
  const bedarfe = d.bedarfe.filter((b) => b.datum === datum && b.saal_id === saal.id && b.rolle === rolle);
  if (!bedarfe.length) {
    return frage(
      `Für ${saal.name} am ${datumLang(datum)} gibt es keinen ${ROLLE_TEXT[rolle]}. Bitte zuerst den Bedarf mit OP-Zeit anlegen.`,
      vorschlag("Bedarf anlegen (OP-Zeit ergänzen)", satz("bedarf", { ...t, personen: [], zeit: null, rolle: null }, heute)),
      ...(p.typ === "studierend" ? [vorschlag("Oder zusätzlich einplanen", satz("plane", t, heute, { zusaetzlich: true }))] : []),
    );
  }
  if (d.einsaetze.some((e) => bedarfe.some((b) => b.id === e.bedarf_id) && e.person_id === p.id)) {
    return frage(`${p.name} ist dort schon eingeplant. Möchten Sie die Dienstzeit ändern?`, vorschlag("Dienstzeit ändern", satz("dienst", t, heute)));
  }
  const frei = bedarfe.find((b) => hatFreienPlatz(d, b));
  if (!frei) {
    const belegt = d.einsaetze.find((e) => bedarfe.some((b) => b.id === e.bedarf_id));
    const andere = d.personen.find((x) => x.id === belegt?.person_id);
    return frage(
      `Der ${ROLLE_TEXT[rolle]} in ${saal.name} am ${datumLang(datum)} ist schon besetzt${andere ? ` (${andere.name})` : ""}.`,
      ...(andere ? [vorschlag(`${andere.name} austragen`, satz("entferne", { ...t, personen: [andere], zeit: null }, heute))] : []),
      ...(p.typ === "studierend" ? [vorschlag("Zusätzlich einplanen (schließt keinen Platz)", satz("plane", t, heute, { zusaetzlich: true }))] : []),
    );
  }
  einsatz.bedarf_id = frei.id;
  return {
    zeilen: [ok(`Wird eingeplant: ${p.name}, ${ROLLE_TEXT[rolle]} ${saal.name}, ${datumLang(datum)}, Dienst ${zeitspanne(zeit.start, zeit.ende)}${autoHinweis}.`)],
    aktion: { typ: "einsatzSpeichern", einsatz, alt: null, beschreibung: `${p.name} eingeplant` },
    ansicht: { datum, standortId: saal.standort_id },
  };
}

function entferne(t: Teile, d: Planungsdaten, heute: string): Ergebnis {
  const r = findeBesetzten(t, "entferne", d, heute);
  if ("erg" in r) return r.erg;
  const e = r.e;
  const p = d.personen.find((x) => x.id === e.person_id);
  return {
    zeilen: [ok(`Wird ausgetragen: ${p?.name}, ${ortText(d, e)}, ${datumLang(e.datum)}.`), info("Der Bedarf bleibt bestehen und steht dann als „Unbesetzt“ in der Ansicht.")],
    aktion: { typ: "einsatzEntfernen", id: e.id, version: e.version, beschreibung: `${p?.name} ausgetragen` },
    ansicht: { datum: e.datum, standortId: e.standort_id },
  };
}

function dienst(t: Teile, verb: "dienst" | "ende", d: Planungsdaten, heute: string): Ergebnis {
  const r = findeBesetzten(t, verb, d, heute);
  if ("erg" in r) return r.erg;
  const e = r.e;
  let neu: Zeit | null = t.zeit;
  if (!neu && t.uhr && verb === "ende") {
    if (t.uhr <= e.start) return frage(`Das Ende ${t.uhr} liegt nicht nach dem Beginn ${e.start}.`);
    neu = { start: e.start, ende: t.uhr };
  }
  if (!neu) {
    return frage(verb === "ende" ? "Um wie viel Uhr endet der Dienst?" : "Von wann bis wann soll der Dienst gehen?", vorschlag("Eingabe übernehmen und Zeit ergänzen", satz(verb, t, heute)));
  }
  const p = d.personen.find((x) => x.id === e.person_id);
  const einsatz = { ...e, start: neu.start, ende: neu.ende, ende_art: neu.ende ? "fest" : e.ende_art === "fest" ? "offen_bis_op_ende" : e.ende_art, ende_datum: null };
  return {
    zeilen: [ok(`Dienstzeit wird geändert: ${p?.name}, ${ortText(d, e)}: ${zeitspanne(neu.start, neu.ende)} (vorher ${einsatzZeitText(e)}).`)],
    aktion: { typ: "einsatzSpeichern", einsatz: einsatz as unknown as Record<string, unknown>, alt: e, beschreibung: `Dienstzeit von ${p?.name} geändert` },
    ansicht: { datum: e.datum, standortId: e.standort_id },
  };
}

function bedarf(t: Teile, d: Planungsdaten, heute: string): Ergebnis {
  const fehlt: string[] = [];
  if (!t.datum) fehlt.push("der Tag");
  if (!t.saal) fehlt.push("der Saal");
  if (!t.zeit) fehlt.push("die OP-Zeit (zum Beispiel von 7:30 bis 15 Uhr)");
  if (fehlt.length) return frage(`Für den neuen Bedarf fehlt noch: ${fehlt.join(", ")}.`, vorschlag("Eingabe übernehmen und ergänzen", satz("bedarf", t, heute)));
  const saal = t.saal as Saal;
  const datum = t.datum as string;
  const zeit = t.zeit as Zeit;
  if (d.programme.some((p) => p.datum === datum && p.saal_id === saal.id)) return frage(`Für ${saal.name} am ${datumLang(datum)} gibt es schon ein Programm.`);
  return {
    zeilen: [ok(`Wird angelegt: OP-Programm ${saal.name}, ${datumLang(datum)}, OP-Zeit ${zeitspanne(zeit.start, zeit.ende)}, Status „angefragt“, mit Arzt- und Pflegeplatz.`)],
    aktion: {
      typ: "programmSpeichern",
      programm: { datum, standort_id: saal.standort_id, saal_id: saal.id, art: "einzeltermin", op_start: zeit.start, op_ende: zeit.ende, status: "angefragt", meldung: "Im Planungsterminal erfasst" },
      beschreibung: `Bedarf ${saal.name} angelegt`,
    },
    ansicht: { datum, standortId: saal.standort_id },
  };
}

export function fuehreAus(roh: string, d: Planungsdaten, heute: string): Ergebnis {
  const norm = normalisiere(roh);
  if (!norm) return { zeilen: [] };
  if (norm === "?") return { zeilen: HILFE };
  const t = zerlege(norm.split(" "), d, heute);
  if (t.fehler.length) return { zeilen: t.fehler.map((text) => ({ art: "fehler" as const, text })) };
  let verb = t.verb;
  if (!verb) {
    if (t.personen.length === 1 && t.zeit) verb = "plane";
    else if (t.personen.length === 0 && !t.zeit && (t.datum || t.standort || t.saal) && !t.unbekannt.length) verb = "zeige";
    else if (t.personen.length === 1 && !t.zeit && !t.unbekannt.length) {
      return frage(
        `Was soll mit ${t.personen[0].name} passieren?`,
        vorschlag("Einplanen (Zeit ergänzen)", satz("plane", t, heute)),
        vorschlag("Austragen", satz("entferne", t, heute)),
        vorschlag("Anzeigen, wo eingeplant", satz("zeige", t, heute)),
      );
    } else if (t.saal && t.zeit && !t.personen.length) {
      return frage("Möchten Sie einen neuen Bedarf anlegen?", vorschlag("Ja, Bedarf anlegen", satz("bedarf", t, heute)));
    } else return frage(`„${roh.trim()}“ habe ich nicht verstanden. Tippen Sie „hilfe“ oder nutzen Sie die Beispiele unten.`);
  }
  if (t.unbekannt.length) {
    return frage(
      `${t.unbekannt.length === 1 ? "Das Wort" : "Die Wörter"} ${t.unbekannt.map((w) => `„${w}“`).join(", ")} habe ich nicht verstanden. „personen“ zeigt alle Namen.`,
      vorschlag("Ohne diese Wörter übernehmen", satz(verb, t, heute)),
    );
  }
  if (t.personen.length > 1) return frage(`Bitte nur eine Person pro Eingabe nennen. Verstanden: ${t.personen.map((p) => p.name).join(", ")}.`);
  let erg: Ergebnis;
  switch (verb) {
    case "hilfe":
      erg = { zeilen: HILFE };
      break;
    case "leeren":
      erg = { zeilen: [], steuerung: "leeren" };
      break;
    case "rueckgaengig":
      erg = { zeilen: [], steuerung: "rueckgaengig" };
      break;
    case "zuruecksetzen":
      erg = { zeilen: [], steuerung: "zuruecksetzen" };
      break;
    case "personen":
      erg = { zeilen: [info("Personen in der Demo. Der Vorname genügt."), ...d.personen.map((p): Zeile => ({ art: "hilfe", text: `${p.bezeichnung}${p.aktiv ? "" : " (deaktiviert)"}`, code: p.name }))] };
      break;
    case "saele":
      erg = { zeilen: d.saele.map((s): Zeile => ({ art: "hilfe", text: d.standorte.find((x) => x.id === s.standort_id)?.name ?? "", code: `${s.name} (${s.kuerzel})` })) };
      break;
    case "zeige":
      erg = zeige(t, d);
      break;
    case "bedarf":
      erg = bedarf(t, d, heute);
      break;
    case "plane":
      erg = plane(t, d, heute);
      break;
    case "entferne":
      erg = entferne(t, d, heute);
      break;
    case "dienst":
    case "ende":
      erg = dienst(t, verb, d, heute);
      break;
    default:
      erg = frage("Unbekannter Befehl.");
  }
  if (t.korrekturen.length) erg.zeilen = [...t.korrekturen.map(info), ...erg.zeilen];
  return erg;
}
