// Gemeinsame Typen, Beschriftungen und Zeit-Hilfen (Server und Browser).
// Alle Daten der Demo sind erfunden. Zeiten sind Ortszeit Europe/Berlin (Vorschlag, vor Echtbetrieb bestätigen).

export type PersonTyp = "arzt" | "pflege" | "studierend";
export type BedarfRolle = "arzt" | "pflege" | "awr" | "sonstiges";
export type Taetigkeit = "op" | "awr" | "teamtag" | "besprechung" | "inventur" | "einarbeitung" | "sonstiges";
export type EndeArt = "fest" | "offen_bis_op_ende" | "unbekannt";
export type ProgrammStatus = "ungeklaert" | "angefragt" | "bestaetigt" | "abgesagt";
export type ProgrammArt = "wiederkehrend" | "einzeltermin";
export type EinsatzStatus = "geplant" | "pruefen" | "ungeklaert";
export type KontoRolle = "dispo" | "freigabe" | "mitarbeit" | "zeit" | "personal" | "admin";
export type QualiStatus = "bestaetigt" | "abgelaufen" | "unbekannt";
export type AntragArt = "tausch" | "uebernahme" | "boerse";
export type AntragStatus =
  | "angeboten"
  | "beantragt"
  | "zur_freigabe"
  | "genehmigt"
  | "abgelehnt"
  | "zurueckgezogen"
  | "ungueltig";

export interface Quali {
  code: string;
  status: QualiStatus;
  bis: string | null;
}
export interface Person {
  id: string;
  name: string;
  kuerzel: string;
  typ: PersonTyp;
  bezeichnung: string;
  aktiv: boolean;
  quali: Quali[];
}
export interface Standort {
  id: string;
  name: string;
  hinweis: string;
}
export interface Saal {
  id: string;
  standort_id: string;
  name: string;
  kuerzel: string;
}
export interface Programm {
  id: string;
  datum: string;
  standort_id: string;
  saal_id: string | null;
  art: ProgrammArt;
  op_start: string | null;
  op_ende: string | null;
  status: ProgrammStatus;
  meldung: string;
  absage_grund: string;
  version: number;
  quelle: string;
}
export interface Bedarf {
  id: string;
  programm_id: string | null;
  datum: string;
  standort_id: string;
  saal_id: string | null;
  rolle: BedarfRolle;
  anzahl: number;
  start: string;
  ende: string | null;
  quali: string;
  beschreibung: string;
  version: number;
  quelle: string;
}
export interface Abschnitt {
  standort_id: string;
  saal_id: string | null;
  start: string;
  ende: string | null;
  taetigkeit: Taetigkeit;
}
export interface Einsatz {
  id: string;
  person_id: string;
  bedarf_id: string | null;
  datum: string;
  standort_id: string;
  saal_id: string | null;
  taetigkeit: Taetigkeit;
  start: string;
  ende: string | null;
  ende_art: EndeArt;
  ende_datum: string | null;
  status: EinsatzStatus;
  pruefen_grund: string;
  einarbeitung: boolean;
  betreuer_id: string | null;
  abschnitte: Abschnitt[];
  notiz: string;
  version: number;
  quelle: string;
  import_lauf: string | null;
  geaendert: string;
}
export interface Verfuegbarkeit {
  id: string;
  person_id: string;
  datum: string;
  start: string | null;
  ende: string | null;
  art: "verfuegbar" | "nicht_verfuegbar" | "ungeklaert";
  quelle: string;
  notiz: string;
}
export interface Abwesenheit {
  id: string;
  person_id: string;
  von: string;
  bis: string;
  status: "beantragt" | "bestaetigt" | "abgelehnt";
  /** Nur für Personalverwaltung und die betroffene Person, sonst null. */
  grund: string | null;
}
export interface Wunsch {
  id: string;
  person_id: string;
  typ: "frei" | "dienst" | "standort";
  datum: string;
  standort_id: string | null;
  text: string;
  status: "offen" | "genehmigt" | "abgelehnt" | "zurueckgezogen";
  antwort: string;
  erstellt: string;
}
export interface Anweisung {
  id: string;
  ziel_typ: "person" | "einsatz" | "standort" | "team";
  ziel_id: string;
  text: string;
  version: number;
  autor_name: string;
  geaendert: string;
  aktiv: boolean;
  bestaetigt_anzahl?: number;
}
export interface Kommentar {
  id: string;
  einsatz_id: string;
  autor_name: string;
  autor_rolle: string;
  text: string;
  zeit: string;
}
export interface Antrag {
  id: string;
  art: AntragArt;
  anbieter_id: string | null;
  einsatz_a: string | null;
  version_a: number | null;
  interessent_id: string | null;
  einsatz_b: string | null;
  version_b: number | null;
  bedarf_id: string | null;
  status: AntragStatus;
  zust_anbieter: boolean;
  zust_interessent: boolean;
  entscheidung: string;
  erstellt: string;
  geaendert: string;
}
export interface Vorlage {
  id: string;
  name: string;
  taetigkeit: Taetigkeit;
  start: string;
  ende: string | null;
  ende_art: EndeArt;
}
export interface Regel {
  code: string;
  modus: string;
}
export interface Planungsdaten {
  personen: Person[];
  standorte: Standort[];
  saele: Saal[];
  programme: Programm[];
  bedarfe: Bedarf[];
  einsaetze: Einsatz[];
  verfuegbarkeiten: Verfuegbarkeit[];
  abwesenheiten: Abwesenheit[];
  wuensche: Wunsch[];
  regeln: Regel[];
  vorlagen: Vorlage[];
  anweisungen: Anweisung[];
  kommentare: Kommentar[];
  antraege: Antrag[];
  funktionen: Record<string, boolean>;
  letzteVersion: { nummer: number; zeit: string; autor_name: string } | null;
  aenderungenSeitVersion: number;
}
export interface KontoInfo {
  id: string;
  name: string;
  login: string;
  rollen: KontoRolle[];
  bereich: string;
  person_id: string | null;
}
export interface Sitzung {
  konto: KontoInfo | null;
  demoModus: boolean;
  demoKonten: { id: string; name: string; rollen: KontoRolle[]; beschreibung: string }[];
}

// ---------- Beschriftungen ----------

export const TYP_TEXT: Record<PersonTyp, string> = {
  arzt: "Arzt/Ärztin",
  pflege: "Pflegekraft",
  studierend: "Studierende",
};
export const ROLLE_TEXT: Record<BedarfRolle, string> = {
  arzt: "Arztplatz",
  pflege: "Pflegeplatz",
  awr: "Aufwachraum",
  sonstiges: "Sonstiger Bedarf",
};
export const TAETIGKEIT_TEXT: Record<Taetigkeit, string> = {
  op: "OP",
  awr: "Aufwachraum",
  teamtag: "Teamtag",
  besprechung: "Besprechung",
  inventur: "Inventarisierung",
  einarbeitung: "Einarbeitung",
  sonstiges: "Sonstiges",
};
export const ENDE_ART_TEXT: Record<EndeArt, string> = {
  fest: "Festes Ende",
  offen_bis_op_ende: "Ende offen (bis OP-Ende)",
  unbekannt: "Ende unbekannt",
};
export const PROGRAMM_STATUS_TEXT: Record<ProgrammStatus, string> = {
  ungeklaert: "Ungeklärt",
  angefragt: "Angefragt",
  bestaetigt: "Bestätigt",
  abgesagt: "Abgesagt",
};
export const PROGRAMM_ART_TEXT: Record<ProgrammArt, string> = {
  wiederkehrend: "Wiederkehrend",
  einzeltermin: "Einzeltermin",
};
export const EINSATZ_STATUS_TEXT: Record<EinsatzStatus, string> = {
  geplant: "Geplant",
  pruefen: "Zu prüfen",
  ungeklaert: "Ungeklärt",
};
export const KONTO_ROLLE_TEXT: Record<KontoRolle, string> = {
  dispo: "Disposition",
  freigabe: "Veröffentlichen",
  mitarbeit: "Mitarbeitende",
  zeit: "Zeitprüfung",
  personal: "Personalverwaltung",
  admin: "Technische Administration",
};
export const ANTRAG_ART_TEXT: Record<AntragArt, string> = {
  tausch: "Diensttausch",
  uebernahme: "Übernahme ohne Gegendienst",
  boerse: "Bewerbung auf offenen Platz",
};
export const ANTRAG_STATUS_TEXT: Record<AntragStatus, string> = {
  angeboten: "Angeboten",
  beantragt: "Beantragt, Zustimmung offen",
  zur_freigabe: "Wartet auf Disposition",
  genehmigt: "Genehmigt",
  abgelehnt: "Abgelehnt",
  zurueckgezogen: "Zurückgezogen",
  ungueltig: "Ungültig, Plan inzwischen geändert",
};
export const WUNSCH_TYP_TEXT: Record<Wunsch["typ"], string> = {
  frei: "Wunsch: frei",
  dienst: "Wunsch: Dienst",
  standort: "Wunsch: Standort",
};
export const WUNSCH_STATUS_TEXT: Record<Wunsch["status"], string> = {
  offen: "Offen",
  genehmigt: "Genehmigt",
  abgelehnt: "Abgelehnt",
  zurueckgezogen: "Zurückgezogen",
};
export const VERF_TEXT: Record<Verfuegbarkeit["art"], string> = {
  verfuegbar: "Verfügbar",
  nicht_verfuegbar: "Nicht verfügbar",
  ungeklaert: "Ungeklärt",
};
export const ABW_STATUS_TEXT: Record<Abwesenheit["status"], string> = {
  beantragt: "Beantragt",
  bestaetigt: "Bestätigt",
  abgelehnt: "Abgelehnt",
};

/** Welche Berufsgruppe passt auf welchen Bedarf (bestätigt: Arztplatz Arzt; Pflegeplatz Pflege oder Studierende). */
export function rollenBedarf(rolle: BedarfRolle): string {
  if (rolle === "arzt") return "Benötigt wird eine Ärztin oder ein Arzt.";
  if (rolle === "pflege") return "Benötigt wird eine Pflegekraft. Studierende dürfen den Pflegeplatz im regulären OP-Alltag übernehmen.";
  if (rolle === "awr") return "Aufwachraum. Studierende dürfen hier nicht allein eingeplant werden; welche Begleitung nötig ist, ist offen.";
  return "Sonstiger Bedarf.";
}

export function passtAufRolle(typ: PersonTyp, rolle: BedarfRolle): boolean {
  if (rolle === "arzt") return typ === "arzt";
  if (rolle === "pflege") return typ === "pflege" || typ === "studierend";
  return true;
}

// ---------- Zeit ----------

export const ZEITZONE = "Europe/Berlin";
const zwei = (n: number) => String(n).padStart(2, "0");

export function istUhrzeit(v: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}
export function minuten(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
export function uhrAusMinuten(min: number): string {
  const t = ((min % 1440) + 1440) % 1440;
  return `${zwei(Math.floor(t / 60))}:${zwei(t % 60)}`;
}
export function tagMinuten(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 60000);
}
export function tageZwischen(a: string, b: string): number {
  return Math.round((tagMinuten(b) - tagMinuten(a)) / 1440);
}
/** Minuten ab Mitternacht des Einsatztags; bis = null bei offenem Ende. Halboffenes Intervall [von, bis). */
export function intervall(e: { datum: string; start: string; ende: string | null; ende_datum?: string | null }): {
  von: number;
  bis: number | null;
} {
  const von = minuten(e.start);
  if (e.ende === null) return { von, bis: null };
  let bis = minuten(e.ende);
  if (e.ende_datum && e.ende_datum > e.datum) bis += 1440 * tageZwischen(e.datum, e.ende_datum);
  return { von, bis };
}
/** Tagesübergreifendes Intervall in absoluten Kalendertags-Minuten (erkennt auch Nachtdienste über Mitternacht). */
export function absolutIntervall(e: { datum: string; start: string; ende: string | null; ende_datum?: string | null }): {
  von: number;
  bis: number | null;
  bisOffenGrenze: number;
} {
  const basis = tagMinuten(e.datum);
  const iv = intervall(e);
  const von = basis + iv.von;
  const bis = iv.bis === null ? null : basis + iv.bis;
  return { von, bis, bisOffenGrenze: bis ?? Math.max(von + 1, basis + 1440) };
}
/** Alle Kalendertage, die ein Einsatz zeitlich berührt (inkl. Folgetag bei Nachtarbeit). */
export function beruehrteTage(e: { datum: string; ende: string | null; ende_datum?: string | null }): string[] {
  if (e.ende && e.ende_datum && e.ende_datum > e.datum && e.ende > "00:00") return [e.datum, e.ende_datum];
  return [e.datum];
}
export function einsatzZeitText(e: Pick<Einsatz, "datum" | "start" | "ende" | "ende_art" | "ende_datum">): string {
  const ende =
    e.ende ?? (e.ende_art === "offen_bis_op_ende" ? "Ende offen (bis OP-Ende)" : "Ende offen (unbekannt)");
  const naechster = e.ende && e.ende_datum && e.ende_datum !== e.datum ? ` am ${datumKurz(e.ende_datum)}` : "";
  return `${e.start} bis ${ende}${naechster}`;
}
export function zeitspanne(start: string | null, ende: string | null): string {
  if (!start) return "Zeit offen";
  return `${start} bis ${ende ?? "Ende offen"}`;
}

// ---------- Datum (deterministisch, UTC-Rechnung auf Kalendertagen) ----------

const TAGE_KURZ = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const TAGE_LANG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
export const MONATE_KURZ = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
export const MONATE_LANG = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];

function teile(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const wt = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wt };
}
export function istGueltigesDatum(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const { y, m, d } = teile(iso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export function datumLang(iso: string): string {
  const { y, m, d, wt } = teile(iso);
  return `${TAGE_LANG[wt]}, ${zwei(d)}.${zwei(m)}.${y}`;
}
export function datumKurz(iso: string): string {
  const { m, d, wt } = teile(iso);
  return `${TAGE_KURZ[wt]}, ${zwei(d)}.${zwei(m)}.`;
}
export function datumZahl(iso: string): string {
  const { y, m, d } = teile(iso);
  return `${zwei(d)}.${zwei(m)}.${y}`;
}
export function wochentag(iso: string): number {
  return teile(iso).wt;
}
export function datumTerminal(iso: string, jahr: number): string {
  const { y, m, d } = teile(iso);
  return y === jahr ? `${d}.${MONATE_KURZ[m - 1]}` : `${zwei(d)}.${zwei(m)}.${y}`;
}
export function tagVerschieben(iso: string, delta: number): string {
  const { y, m, d } = teile(iso);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}
export function monatVon(iso: string): string {
  return iso.slice(0, 7);
}
export function monatText(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONATE_LANG[m - 1]} ${y}`;
}
export function monatVerschieben(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${zwei(dt.getUTCMonth() + 1)}`;
}
export function tageDesMonats(ym: string): string[] {
  const [y, m] = ym.split("-").map(Number);
  const anzahl = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: anzahl }, (_, i) => `${ym}-${zwei(i + 1)}`);
}

/** Zeitpunkt (ISO, UTC) in Europe/Berlin anzeigen. */
export function zeitpunktText(iso: string): string {
  try {
    return new Intl.DateTimeFormat("de-DE", {
      timeZone: ZEITZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const berlinFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZEITZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Kalendertag und Uhrzeit eines Zeitpunkts in Europe/Berlin. */
export function berlin(iso: string): { datum: string; uhr: string } {
  const teileF = berlinFmt.formatToParts(new Date(iso));
  const g = (t: string) => teileF.find((p) => p.type === t)?.value ?? "00";
  return { datum: `${g("year")}-${g("month")}-${g("day")}`, uhr: `${g("hour")}:${g("minute")}` };
}

function berlinOffsetMs(utcMs: number): number {
  const b = berlin(new Date(utcMs).toISOString());
  const [y, m, d] = b.datum.split("-").map(Number);
  const [hh, mm] = b.uhr.split("-").join(":").split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - utcMs;
}

/**
 * Prüft eine lokale Uhrzeit in Europe/Berlin ohne feste UTC-Verschiebung:
 * - "nicht_existent": übersprungene Stunde bei Sommerzeit-Umstellung (z. B. 29.03.2026 02:30)
 * - "mehrdeutig": doppelte Stunde bei Winterzeit-Umstellung (z. B. 25.10.2026 02:30)
 * - "normal": eindeutig vorhanden
 */
export function pruefeOrtszeitBerlin(datum: string, uhr: string): "normal" | "nicht_existent" | "mehrdeutig" {
  const [y, m, d] = datum.split("-").map(Number);
  const [hh, mm] = uhr.split(":").map(Number);
  const basisUtc = Date.UTC(y, m - 1, d, hh, mm);
  const vor = berlinOffsetMs(basisUtc - 6 * 3600_000);
  const nach = berlinOffsetMs(basisUtc + 6 * 3600_000);
  if (vor === nach) return "normal";
  const passt = (off: number) => {
    const b = berlin(new Date(basisUtc - off).toISOString());
    return b.datum === datum && b.uhr === uhr;
  };
  const p1 = passt(vor);
  const p2 = passt(nach);
  if (p1 && p2) return "mehrdeutig";
  if (!p1 && !p2) return "nicht_existent";
  return "normal";
}

export function heuteBerlin(): string {
  return berlin(new Date().toISOString()).datum;
}

export function personName(personen: Person[], id: string | null | undefined): string {
  if (!id) return "Niemand";
  return personen.find((p) => p.id === id)?.name ?? "Unbekannte Person";
}
export function vorname(name: string): string {
  return name.replace(/^Dr\.\s*/, "").split(" ")[0];
}

/**
 * Berechnet den regulären Arbeitsbeginn Pflege laut Dokument „Anfangszeiten Pflege · NaPraM“ (Nr. 1 bis 15):
 * 1. Implaneo: 1 aktiver Saal/Patient -> 45 Min. vor Beginn; >=2 aktive Säle/Patienten -> 75 Min. vor frühestem Beginn
 * 2. LMC: 06:55 · 3. OCM: 06:40 · 4. artedent: 07:00 · 5. munichdent: 06:45 · 6. Dr. Kleeberger: 06:45
 * 7. Jaws&Faces: 07:15 · 8. Derma Sendlinger Tor: 07:00 · 9. Smile forever: 07:30 · 10. Gilching: 07:15
 * 11. True Ästhetics: 07:45 · 12. MVZ Engelschalk: 07:15 · 13. BBM: 07:15 · 14. Ästhetik am Isartor: 07:30 · 15. Isthetikum: 07:00
 */
export function pflegeAnfangszeit(
  d: Pick<Planungsdaten, "programme" | "saele">,
  saalId: string | null,
  datum: string,
  opStartOverride?: string | null,
): string {
  if (!saalId) return "07:00";
  const prog = d.programme.find((p) => p.datum === datum && p.saal_id === saalId && p.status !== "abgesagt");
  const meldung = (prog?.meldung ?? "").toLowerCase();
  if (saalId === "sa-impl-12" || saalId === "sa-impl-34" || meldung.includes("implaneo")) {
    const starts = d.programme
      .filter((p) => p.datum === datum && p.status !== "abgesagt" && (p.saal_id === "sa-impl-12" || p.saal_id === "sa-impl-34" || p.meldung.toLowerCase().includes("implaneo")))
      .map((p) => (p.saal_id === saalId && opStartOverride ? opStartOverride : p.op_start))
      .filter((s): s is string => !!s);
    if (opStartOverride && !starts.length) starts.push(opStartOverride);
    if (starts.length >= 2) {
      const fruehester = [...starts].sort()[0];
      return uhrAusMinuten(Math.max(0, minuten(fruehester) - 75));
    }
    if (starts.length === 1) return uhrAusMinuten(Math.max(0, minuten(starts[0]) - 45));
    return "06:30";
  }
  if (saalId === "sa-lmc-1" || saalId === "sa-lmc-2") return "06:55";
  if (saalId.startsWith("sa-ocm-")) return "06:40";
  if (saalId === "sa-artedent") return meldung.includes("jaws") ? "07:15" : "07:00";
  if (saalId === "sa-derma") return meldung.includes("munichdent") ? "06:45" : "07:00";
  if (saalId === "sa-kleeberger") return "06:45";
  if (saalId === "sa-engelschalk") return "07:15";
  if (saalId === "sa-bbm") return meldung.includes("isartor") || meldung.includes("ästhetik") ? "07:30" : "07:15";
  if (saalId === "sa-smile") return "07:30";
  if (saalId === "sa-gilching") return "07:15";
  if (saalId === "sa-true") return "07:45";
  if (saalId === "sa-isthetikum") return "07:00";
  if (saalId === "sa-einstein") return "08:00";
  if (saalId === "sa-zusatz") {
    if (meldung.includes("desmyt") || meldung.includes("engelschalk") || meldung.includes("buchberger")) return "07:15";
    if (meldung.includes("kleeberger") || meldung.includes("list") || meldung.includes("munichdent")) return "06:45";
    return "07:00";
  }
  return "07:00";
}

/** Liefert Beginn und Ende des OP-Tags für einen Saal an einem Datum (Ende = OP-Tag Ende). */
export function opTagZeiten(
  d: Pick<Planungsdaten, "programme">,
  saalId: string | null,
  datum: string,
): { op_start: string | null; op_ende: string | null } {
  if (!saalId) return { op_start: null, op_ende: null };
  const prog = d.programme.find((p) => p.datum === datum && p.saal_id === saalId && p.status !== "abgesagt");
  return { op_start: prog?.op_start ?? null, op_ende: prog?.op_ende ?? null };
}
