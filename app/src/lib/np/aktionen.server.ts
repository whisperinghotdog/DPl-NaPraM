// Alle Server-Aktionen der NaPraM-Demo. Rechte werden hier serverseitig geprüft,
// unabhängig davon, welche Schaltflächen der Browser zeigt.
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import {
  Fehler,
  alle,
  auswahl,
  batchAusfuehren,
  datum,
  eins,
  einfuegen,
  ganzzahl,
  gleich,
  jetzt,
  kontoAusAnfrage,
  metaLesen,
  metaSetzen,
  neueId,
  optText,
  optUhr,
  passwortHash,
  protokoll,
  sitzungAnlegen,
  sitzungsCookie,
  sql,
  text,
  uhr,
  vielEinfuegen,
  waechter,
  cookieLesen,
  COOKIE,
  type Row,
} from "./basis.server";
import { PLANUNGS_TABELLEN, demoDaten, demoKonten } from "./seed.server";
import { REGELN, pruefeEinsatz } from "./pruefungen";
import {
  berlin,
  datumLang,
  einsatzZeitText,
  minuten,
  passtAufRolle,
  pflegeAnfangszeit,
  pruefeOrtszeitBerlin,
  tagVerschieben,
  type Abschnitt,
  type Abwesenheit,
  type Antrag,
  type Anweisung,
  type Bedarf,
  type Einsatz,
  type KontoInfo,
  type KontoRolle,
  type Kommentar,
  type Person,
  type Planungsdaten,
  type Programm,
  type Sitzung,
  type Verfuegbarkeit,
  type Vorlage,
  type Wunsch,
} from "./typen";

const SEED_VERSION = "napram-plan-1";
export const FUNKTIONEN_STANDARD: Record<string, boolean> = {
  tausch: true,
  uebernahme: false,
  boerse: false,
  lesebestaetigung: true,
};

export interface Antwort {
  status: number;
  body: unknown;
  cookie?: string;
}

interface Ctx {
  db: D1Database;
  konto: Row | null;
  request: Request;
  cookie?: string;
}

// ---------- Abbildung der Datenbankzeilen ----------

const b = (v: unknown) => v === 1 || v === true || v === "1";
function j<T>(v: unknown, f: T): T {
  if (typeof v !== "string") return f;
  try {
    return JSON.parse(v) as T;
  } catch {
    return f;
  }
}
const n = (v: unknown) => (v === undefined || v === null ? null : (v as string));

const mapPerson = (r: Row): Person => ({
  id: r.id,
  name: r.name,
  kuerzel: r.kuerzel,
  typ: r.typ,
  bezeichnung: r.bezeichnung,
  aktiv: b(r.aktiv),
  quali: j(r.quali, []),
});
const mapProgramm = (r: Row): Programm => ({
  id: r.id,
  datum: r.datum,
  standort_id: r.standort_id,
  saal_id: n(r.saal_id),
  art: r.art,
  op_start: n(r.op_start),
  op_ende: n(r.op_ende),
  status: r.status,
  meldung: r.meldung ?? "",
  absage_grund: r.absage_grund ?? "",
  version: Number(r.version),
  quelle: r.quelle,
});
const mapBedarf = (r: Row): Bedarf => ({
  id: r.id,
  programm_id: n(r.programm_id),
  datum: r.datum,
  standort_id: r.standort_id,
  saal_id: n(r.saal_id),
  rolle: r.rolle,
  anzahl: Number(r.anzahl),
  start: r.start,
  ende: n(r.ende),
  quali: r.quali ?? "",
  beschreibung: r.beschreibung ?? "",
  version: Number(r.version),
  quelle: r.quelle,
});
const mapEinsatz = (r: Row): Einsatz => ({
  id: r.id,
  person_id: r.person_id,
  bedarf_id: n(r.bedarf_id),
  datum: r.datum,
  standort_id: r.standort_id,
  saal_id: n(r.saal_id),
  taetigkeit: r.taetigkeit,
  start: r.start,
  ende: n(r.ende),
  ende_art: r.ende_art,
  ende_datum: n(r.ende_datum),
  status: r.status,
  pruefen_grund: r.pruefen_grund ?? "",
  einarbeitung: b(r.einarbeitung),
  betreuer_id: n(r.betreuer_id),
  abschnitte: typeof r.abschnitte === "string" ? j(r.abschnitte, []) : (r.abschnitte ?? []),
  notiz: r.notiz ?? "",
  version: Number(r.version),
  quelle: r.quelle,
  import_lauf: n(r.import_lauf),
  geaendert: r.geaendert,
});
const mapVerf = (r: Row): Verfuegbarkeit => ({
  id: r.id,
  person_id: r.person_id,
  datum: r.datum,
  start: n(r.start),
  ende: n(r.ende),
  art: r.art,
  quelle: r.quelle,
  notiz: r.notiz ?? "",
});
const mapAbw = (r: Row, mitGrund: boolean): Abwesenheit => ({
  id: r.id,
  person_id: r.person_id,
  von: r.von,
  bis: r.bis,
  status: r.status,
  grund: mitGrund ? (r.grund ?? "") : null,
});
const mapWunsch = (r: Row): Wunsch => ({
  id: r.id,
  person_id: r.person_id,
  typ: r.typ,
  datum: r.datum,
  standort_id: n(r.standort_id),
  text: r.text ?? "",
  status: r.status,
  antwort: r.antwort ?? "",
  erstellt: r.erstellt,
});
const mapAnweisung = (r: Row): Anweisung => ({
  id: r.id,
  ziel_typ: r.ziel_typ,
  ziel_id: r.ziel_id,
  text: r.text,
  version: Number(r.version),
  autor_name: r.autor_name,
  geaendert: r.geaendert,
  aktiv: b(r.aktiv),
});
const mapKommentar = (r: Row): Kommentar => ({
  id: r.id,
  einsatz_id: r.einsatz_id,
  autor_name: r.autor_name,
  autor_rolle: r.autor_rolle,
  text: r.text,
  zeit: r.zeit,
});
const mapAntrag = (r: Row): Antrag => ({
  id: r.id,
  art: r.art,
  anbieter_id: n(r.anbieter_id),
  einsatz_a: n(r.einsatz_a),
  version_a: r.version_a === null || r.version_a === undefined ? null : Number(r.version_a),
  interessent_id: n(r.interessent_id),
  einsatz_b: n(r.einsatz_b),
  version_b: r.version_b === null || r.version_b === undefined ? null : Number(r.version_b),
  bedarf_id: n(r.bedarf_id),
  status: r.status,
  zust_anbieter: b(r.zust_anbieter),
  zust_interessent: b(r.zust_interessent),
  entscheidung: r.entscheidung ?? "",
  erstellt: r.erstellt,
  geaendert: r.geaendert,
});
const mapVorlage = (r: Row): Vorlage => ({
  id: r.id,
  name: r.name,
  taetigkeit: r.taetigkeit,
  start: r.start,
  ende: n(r.ende),
  ende_art: r.ende_art,
});

function einsatzZeile(e: Einsatz): Row {
  return {
    id: e.id,
    person_id: e.person_id,
    bedarf_id: e.bedarf_id,
    datum: e.datum,
    standort_id: e.standort_id,
    saal_id: e.saal_id,
    taetigkeit: e.taetigkeit,
    start: e.start,
    ende: e.ende,
    ende_art: e.ende_art,
    ende_datum: e.ende_datum,
    status: e.status,
    pruefen_grund: e.pruefen_grund,
    einarbeitung: e.einarbeitung ? 1 : 0,
    betreuer_id: e.betreuer_id,
    abschnitte: JSON.stringify(e.abschnitte),
    notiz: e.notiz,
    version: e.version,
    quelle: e.quelle,
    import_lauf: e.import_lauf,
    geaendert: e.geaendert,
  };
}

// ---------- Konten und Rechte ----------

function rollenVon(k: Row | null): KontoRolle[] {
  return k ? j<KontoRolle[]>(k.rollen, []) : [];
}
function kontoInfo(k: Row): KontoInfo {
  return { id: k.id, name: k.name, login: k.login, rollen: rollenVon(k), bereich: k.bereich, person_id: n(k.person_id) };
}
function brauche(ctx: Ctx, ...rollen: KontoRolle[]): Row {
  if (!ctx.konto) throw new Fehler(401, "Bitte zuerst anmelden.");
  const r = rollenVon(ctx.konto);
  if (!rollen.some((x) => r.includes(x))) throw new Fehler(403, "Dafür fehlt die Berechtigung.");
  return ctx.konto;
}
function hat(ctx: Ctx, rolle: KontoRolle): boolean {
  return rollenVon(ctx.konto).includes(rolle);
}
function eigenePerson(ctx: Ctx): string {
  const k = brauche(ctx, "mitarbeit");
  if (!k.person_id) throw new Fehler(403, "Diesem Konto ist keine Person zugeordnet.");
  return k.person_id as string;
}
function bereichPruefen(ctx: Ctx, p: Person) {
  const bereich = (ctx.konto?.bereich as string) ?? "alle";
  if (bereich === "alle") return;
  const ok = bereich === "arzt" ? p.typ === "arzt" : p.typ === "pflege" || p.typ === "studierend";
  if (!ok) throw new Fehler(403, `${p.name} liegt außerhalb Ihres Planungsbereichs.`);
}
const kName = (ctx: Ctx) => (ctx.konto?.name as string) ?? "System";
const istHttps = (r: Request) => new URL(r.url).protocol === "https:";

// ---------- Demodaten ----------

async function demoEinspielen(db: D1Database, kontoName: string | null, mitKonten: boolean): Promise<void> {
  const t = jetzt();
  const daten = demoDaten(t);
  const st: D1PreparedStatement[] = [];
  for (const tab of PLANUNGS_TABELLEN) st.push(sql(db, `DELETE FROM ${tab}`));
  if (mitKonten) {
    st.push(sql(db, "DELETE FROM np_konten"));
    st.push(sql(db, "DELETE FROM np_sitzungen"));
    st.push(...vielEinfuegen(db, "np_konten", demoKonten(t)));
    st.push(metaSetzen(db, "demo_modus", "1"));
    st.push(metaSetzen(db, "funktionen", JSON.stringify(FUNKTIONEN_STANDARD)));
    const aliase: Record<string, string> = {};
    for (const p of daten.np_personen) {
      aliase[p.kuerzel as string] = p.id as string;
      aliase[String(p.kuerzel).toUpperCase()] = p.id as string;
    }
    aliase["STUWei"] = "p-stuwei";
    aliase["JeKIr"] = "p-jekir";
    aliase["Jekir"] = "p-jekir";
    aliase["DaBAu"] = "p-dabau";
    aliase["AnVVuc"] = "p-anvuc";
    aliase["Ke-Har"] = "p-kehar";
    st.push(metaSetzen(db, "import_aliase", JSON.stringify(aliase)));
    st.push(
      metaSetzen(
        db,
        "import_spalten",
        JSON.stringify({
          "C: Verfügbarkeiten": "verfuegbarkeit:",
          "D: Studenten": "verfuegbarkeit:",
          "E: Einsteinstrasse": "einsatz:sa-einstein",
          "F: OCM OP2": "einsatz:sa-ocm-op2",
          "G: OCM OP3": "einsatz:sa-ocm-op3",
          "H: OCM OP1": "einsatz:sa-ocm-op1",
          "I: Impl OP 1/2": "einsatz:sa-impl-12",
          "J: Impl OP 3/4": "einsatz:sa-impl-34",
          "K: LMC OP 1": "einsatz:sa-lmc-1",
          "L: LMC OP 2": "einsatz:sa-lmc-2",
          "M: artedent Stelzle": "einsatz:sa-artedent",
          "N: Derma munichdent": "einsatz:sa-derma",
          "O: Kleeberger List": "einsatz:sa-kleeberger",
          "P: Buchberger Desmyttére Engelschalk": "einsatz:sa-engelschalk",
          "Q: URO-BBM Ästhetik am Isartor": "einsatz:sa-bbm",
          "R: Schubert": "einsatz:sa-schubert",
          "S: Zusatztag": "einsatz:sa-zusatz",
          "T: Impl OP 1/2": "programm:sa-impl-12",
          "U: Impl OP 3/4": "programm:sa-impl-34",
          "V: LMC OP 1": "programm:sa-lmc-1",
          "W: LMC OP 2": "programm:sa-lmc-2",
          "X: Jaws&Faces artedent": "programm:sa-artedent",
          "Y: Derma munichdent": "programm:sa-derma",
          "Z: Kleeberger List": "programm:sa-kleeberger",
          "AA: Buchberger Desmyttére Engelschalk": "programm:sa-engelschalk",
          "AB: URO-BBM Ästhetik am Isartor": "programm:sa-bbm",
          "AC: Zusatztag": "programm:sa-zusatz",
          "AD: Info": "hinweis:",
          "AE: Schulferien": "hinweis:",
          "Mühlbach OP 1": "einsatz:sa-lmc-1",
          "Mühlbach OP 2": "einsatz:sa-lmc-2",
          "Seeblick Saal A": "einsatz:sa-kleeberger",
          "Programm Mühlbach OP 1": "programm:sa-lmc-1",
          "Programm Seeblick Saal A": "programm:sa-kleeberger",
        }),
      ),
    );
  }
  for (const [tab, rows] of Object.entries(daten)) st.push(...vielEinfuegen(db, tab, rows));
  const snapshot = {
    programme: daten.np_programme.map(mapProgramm),
    bedarfe: daten.np_bedarfe.map(mapBedarf),
    einsaetze: daten.np_einsaetze.map(mapEinsatz),
  };
  st.push(
    einfuegen(db, "np_versionen", {
      id: "vs-1",
      nummer: 1,
      zeit: t,
      autor_name: "Disposition (Import November & Dezember 2026)",
      notiz: "Ausgangsstand aus DPL NaPraM (Nov/Dez 2026) & Anfangszeiten Pflege",
      daten: JSON.stringify(snapshot),
    }),
  );
  st.push(protokoll(db, "Disposition", "Plan veröffentlicht", "Plan", "vs-1", "Version 1 (Nov/Dez 2026)"));
  const meldungRows = [...new Set(snapshot.einsaetze.map((e) => e.person_id))].map((pid) => ({
    id: neueId("me"),
    person_id: pid,
    ereignis: "version-1",
    text: "Planstand Version 1 (November & Dezember 2026) steht im persönlichen Plan bereit.",
    gelesen: 0,
    zeit: t,
  }));
  st.push(...vielEinfuegen(db, "np_meldungen", meldungRows));
  st.push(protokoll(db, kontoName ?? "System", "Plandaten geladen", "Plan", null, "Nov/Dez 2026 + Anfangszeiten Pflege + Ende = OP-Tag Ende"));
  st.push(metaSetzen(db, "seed_version", SEED_VERSION));
  await batchAusfuehren(db, st);
}

async function sicherstellen(db: D1Database): Promise<void> {
  let v: string | null = null;
  try {
    v = await metaLesen(db, "seed_version");
  } catch {
    throw new Fehler(503, "Die Datenbank ist noch nicht eingerichtet. Bitte in einer Minute erneut versuchen.");
  }
  if (v !== SEED_VERSION) await demoEinspielen(db, null, true);
}

async function funktionen(db: D1Database): Promise<Record<string, boolean>> {
  return { ...FUNKTIONEN_STANDARD, ...j<Record<string, boolean>>(await metaLesen(db, "funktionen"), {}) };
}

// ---------- Plan laden ----------

async function ladePlan(ctx: Ctx): Promise<Planungsdaten> {
  const db = ctx.db;
  const q = (t: string) => sql(db, t);
  const r = await db.batch<Row>([
    q("SELECT * FROM np_personen ORDER BY typ, name"),
    q("SELECT * FROM np_standorte ORDER BY name"),
    q("SELECT * FROM np_saele ORDER BY standort_id, name"),
    q("SELECT * FROM np_programme ORDER BY datum"),
    q("SELECT * FROM np_bedarfe ORDER BY datum, start"),
    q("SELECT * FROM np_einsaetze ORDER BY datum, start"),
    q("SELECT * FROM np_verfuegbarkeit ORDER BY datum"),
    q("SELECT * FROM np_abwesenheiten ORDER BY von"),
    q("SELECT * FROM np_wuensche ORDER BY datum"),
    q("SELECT * FROM np_regeln"),
    q("SELECT * FROM np_vorlagen ORDER BY name"),
    q("SELECT * FROM np_anweisungen ORDER BY geaendert DESC"),
    q("SELECT * FROM np_kommentare ORDER BY zeit"),
    q("SELECT * FROM np_antraege ORDER BY geaendert DESC"),
    q("SELECT nummer, zeit, autor_name FROM np_versionen ORDER BY nummer DESC LIMIT 1"),
    q(
      "SELECT COUNT(*) AS n FROM np_protokoll WHERE objekt IN ('Einsatz','Programm','Bedarf','Import','Tausch') AND id > COALESCE((SELECT MAX(id) FROM np_protokoll WHERE aktion = 'Plan veröffentlicht'), 0)",
    ),
    q("SELECT anweisung_id, version, COUNT(*) AS n FROM np_lesebest GROUP BY anweisung_id, version"),
  ]);
  const res = (i: number) => (r[i]?.results ?? []) as Row[];
  const mitGrund = hat(ctx, "personal");
  const istDispo = hat(ctx, "dispo");
  const lv = res(14)[0];
  const gelesenMap = new Map<string, number>();
  for (const x of res(16)) gelesenMap.set(`${x.anweisung_id}:${x.version}`, Number(x.n));
  return {
    personen: res(0).map(mapPerson),
    standorte: res(1).map((x) => ({ id: x.id, name: x.name, hinweis: x.hinweis ?? "" })),
    saele: res(2).map((x) => ({ id: x.id, standort_id: x.standort_id, name: x.name, kuerzel: x.kuerzel })),
    programme: istDispo ? res(3).map(mapProgramm) : [],
    bedarfe: istDispo ? res(4).map(mapBedarf) : [],
    einsaetze: istDispo ? res(5).map(mapEinsatz) : [],
    verfuegbarkeiten: res(6).map(mapVerf),
    abwesenheiten: res(7).map((x) => mapAbw(x, mitGrund)),
    wuensche: res(8).map(mapWunsch),
    regeln: res(9).map((x) => ({ code: x.code, modus: x.modus })),
    vorlagen: istDispo ? res(10).map(mapVorlage) : [],
    anweisungen: istDispo
      ? res(11).map((x) => {
          const a = mapAnweisung(x);
          return { ...a, bestaetigt_anzahl: gelesenMap.get(`${a.id}:${a.version}`) ?? 0 };
        })
      : [],
    kommentare: istDispo ? res(12).map(mapKommentar) : [],
    antraege: istDispo ? res(13).map(mapAntrag) : [],
    funktionen: await funktionen(db),
    letzteVersion: lv ? { nummer: Number(lv.nummer), zeit: lv.zeit, autor_name: lv.autor_name } : null,
    aenderungenSeitVersion: Number(res(15)[0]?.n ?? 0),
  };
}

async function letzteVersion(db: D1Database): Promise<{ nummer: number; zeit: string; daten: { programme: Programm[]; bedarfe: Bedarf[]; einsaetze: Einsatz[] } } | null> {
  const r = await eins(db, "SELECT nummer, zeit, daten FROM np_versionen ORDER BY nummer DESC LIMIT 1");
  if (!r) return null;
  return { nummer: Number(r.nummer), zeit: r.zeit, daten: j(r.daten, { programme: [], bedarfe: [], einsaetze: [] }) };
}

// ---------- Eingaben ----------

const TAETIGKEITEN = ["op", "awr", "teamtag", "besprechung", "inventur", "einarbeitung", "sonstiges"] as const;
const ENDE_ARTEN = ["fest", "offen_bis_op_ende", "unbekannt"] as const;
const EINSATZ_STATUS = ["geplant", "pruefen", "ungeklaert"] as const;

function einsatzAusEingabe(d: Planungsdaten, x: Row, alt: Einsatz | null): Einsatz {
  if (!x || typeof x !== "object") throw new Fehler(400, "Ungültige Eingabe.");
  const person_id = text(x.person_id, "eine Person", 40);
  const person = d.personen.find((p) => p.id === person_id);
  if (!person) throw new Fehler(400, "Die Person gibt es nicht.");
  if (!person.aktiv && (!alt || alt.person_id !== person_id)) throw new Fehler(400, `${person.name} ist deaktiviert.`);
  const tag = datum(x.datum);
  const standort_id = text(x.standort_id, "einen Standort", 40);
  if (!d.standorte.some((s) => s.id === standort_id)) throw new Fehler(400, "Den Standort gibt es nicht.");
  const saal_id = optText(x.saal_id, "Saal", 40);
  if (saal_id) {
    const saal = d.saele.find((s) => s.id === saal_id);
    if (!saal || saal.standort_id !== standort_id) throw new Fehler(400, "Der Saal gehört nicht zu diesem Standort.");
  }
  const bedarf_id = optText(x.bedarf_id, "Bedarf", 60);
  if (bedarf_id) {
    const bd = d.bedarfe.find((y) => y.id === bedarf_id);
    if (!bd) throw new Fehler(400, "Den Bedarf gibt es nicht.");
    if (bd.datum !== tag || bd.standort_id !== standort_id || (bd.saal_id && saal_id && bd.saal_id !== saal_id)) {
      throw new Fehler(400, "Bedarf und Einsatz passen in Tag oder Ort nicht zusammen.");
    }
  }
  const taetigkeit = auswahl(x.taetigkeit, "Tätigkeit", TAETIGKEITEN);
  const start = uhr(x.start, "den Beginn");
  const ende_art = auswahl(x.ende_art, "Endart", ENDE_ARTEN);
  const ende = ende_art === "fest" ? uhr(x.ende, "das Ende") : null;
  let ende_datum = x.ende_datum ? datum(x.ende_datum, "das Enddatum") : null;
  if (ende_datum === tag) ende_datum = null;
  if (ende_datum && (ende_datum < tag || ende_datum > tagVerschieben(tag, 1))) {
    throw new Fehler(400, "Das Enddatum darf höchstens einen Tag nach dem Einsatztag liegen.");
  }
  if (ende_art !== "fest") ende_datum = null;
  if (ende && !ende_datum && minuten(ende) <= minuten(start)) {
    throw new Fehler(400, "Bei festem Ende muss das Ende nach dem Beginn liegen. Für Nachtarbeit bitte das Enddatum angeben.");
  }
  if (pruefeOrtszeitBerlin(tag, start) === "nicht_existent") {
    throw new Fehler(400, `Die Uhrzeit ${start} existiert am ${datumLang(tag)} wegen der Zeitumstellung (Sommerzeit) nicht.`);
  }
  if (ende && pruefeOrtszeitBerlin(ende_datum ?? tag, ende) === "nicht_existent") {
    throw new Fehler(400, `Die Uhrzeit ${ende} existiert am ${datumLang(ende_datum ?? tag)} wegen der Zeitumstellung (Sommerzeit) nicht.`);
  }
  const status = auswahl(x.status ?? "geplant", "Status", EINSATZ_STATUS);
  const betreuer_id = optText(x.betreuer_id, "Betreuung", 40);
  if (betreuer_id && !d.personen.some((p) => p.id === betreuer_id)) throw new Fehler(400, "Die betreuende Person gibt es nicht.");
  const roh = Array.isArray(x.abschnitte) ? x.abschnitte : [];
  if (roh.length > 6) throw new Fehler(400, "Höchstens sechs Abschnitte.");
  const abschnitte: Abschnitt[] = roh.map((a: Row, i: number) => {
    const st = text(a.standort_id, `den Standort von Abschnitt ${i + 1}`, 40);
    if (!d.standorte.some((s) => s.id === st)) throw new Fehler(400, `Abschnitt ${i + 1}: Standort unbekannt.`);
    const sa = optText(a.saal_id, "Saal", 40);
    if (sa && d.saele.find((s) => s.id === sa)?.standort_id !== st) throw new Fehler(400, `Abschnitt ${i + 1}: Saal passt nicht zum Standort.`);
    const as = uhr(a.start, `den Beginn von Abschnitt ${i + 1}`);
    const ae = optUhr(a.ende, `das Ende von Abschnitt ${i + 1}`);
    if (ae && minuten(ae) <= minuten(as)) throw new Fehler(400, `Abschnitt ${i + 1}: Ende muss nach dem Beginn liegen.`);
    return { standort_id: st, saal_id: sa, start: as, ende: ae, taetigkeit: auswahl(a.taetigkeit, "Tätigkeit", TAETIGKEITEN) };
  });
  const sortiert = [...abschnitte].sort((a, c) => minuten(a.start) - minuten(c.start));
  for (let i = 0; i < sortiert.length; i++) {
    const a = sortiert[i];
    if (minuten(a.start) < minuten(start)) throw new Fehler(400, "Abschnitte müssen innerhalb des Dienstes liegen.");
    if (ende && !ende_datum && a.ende && minuten(a.ende) > minuten(ende)) throw new Fehler(400, "Abschnitte müssen innerhalb des Dienstes liegen.");
    const next = sortiert[i + 1];
    if (next && (a.ende === null || minuten(a.ende) > minuten(next.start))) throw new Fehler(400, "Abschnitte dürfen sich nicht überschneiden.");
  }
  return {
    id: alt?.id ?? neueId("es"),
    person_id,
    bedarf_id,
    datum: tag,
    standort_id,
    saal_id,
    taetigkeit,
    start,
    ende,
    ende_art,
    ende_datum,
    status,
    pruefen_grund: status === "pruefen" ? (optText(x.pruefen_grund, "Prüfgrund", 300) ?? alt?.pruefen_grund ?? "") : "",
    einarbeitung: b(x.einarbeitung) || x.einarbeitung === true,
    betreuer_id,
    abschnitte: sortiert,
    notiz: optText(x.notiz, "Notiz", 300) ?? "",
    version: alt ? alt.version + 1 : 1,
    quelle: alt?.quelle ?? "manuell",
    import_lauf: alt?.import_lauf ?? null,
    geaendert: jetzt(),
  };
}

function aenderungsText(alt: Einsatz | null, neu: Einsatz, personen: Person[]): string {
  if (!alt) return `${personen.find((p) => p.id === neu.person_id)?.name ?? ""}, ${datumLang(neu.datum)}, ${einsatzZeitText(neu)}`;
  const t: string[] = [];
  if (alt.person_id !== neu.person_id) t.push("Person gewechselt");
  if (alt.datum !== neu.datum || alt.standort_id !== neu.standort_id || alt.saal_id !== neu.saal_id) t.push("verschoben");
  if (alt.start !== neu.start || alt.ende !== neu.ende || alt.ende_art !== neu.ende_art) t.push(`Zeit ${einsatzZeitText(alt)} auf ${einsatzZeitText(neu)}`);
  if (alt.status !== neu.status) t.push(`Status ${alt.status} auf ${neu.status}`);
  return t.join(", ") || "Details geändert";
}

// ---------- Aktionen ----------

type Handler = (ctx: Ctx, d: Row) => Promise<unknown>;

const A: Record<string, Handler> = {
  // ----- Anmeldung -----
  async sitzung(ctx) {
    const demo = (await metaLesen(ctx.db, "demo_modus")) === "1";
    const konten = demo
      ? await alle(ctx.db, "SELECT id, name, rollen, beschreibung FROM np_konten WHERE aktiv = 1 ORDER BY person_id IS NOT NULL, id")
      : [];
    const s: Sitzung = {
      konto: ctx.konto ? kontoInfo(ctx.konto) : null,
      demoModus: demo,
      demoKonten: konten.map((k) => ({ id: k.id, name: k.name, rollen: rollenVon(k), beschreibung: k.beschreibung ?? "" })),
    };
    return s;
  },
  async demoAnmelden(ctx, d) {
    if ((await metaLesen(ctx.db, "demo_modus")) !== "1") throw new Fehler(403, "Die Demo-Anmeldung ist ausgeschaltet.");
    const k = await eins(ctx.db, "SELECT * FROM np_konten WHERE id = ? AND aktiv = 1", text(d.konto_id, "ein Konto", 40));
    if (!k) throw new Fehler(404, "Dieses Konto gibt es nicht oder es ist deaktiviert.");
    ctx.cookie = sitzungsCookie(await sitzungAnlegen(ctx.db, k.id), istHttps(ctx.request));
    await protokoll(ctx.db, k.name, "Angemeldet (Demo)", "Konto", k.id).run();
    return { konto: kontoInfo(k) };
  },
  async anmelden(ctx, d) {
    const login = text(d.login, "den Benutzernamen", 60);
    const pw = text(d.passwort, "das Passwort", 200);
    const k = await eins(ctx.db, "SELECT * FROM np_konten WHERE login = ? AND aktiv = 1", login);
    if (!k || !k.pw_hash || !k.pw_salt) throw new Fehler(401, "Benutzername oder Passwort stimmen nicht, oder für das Konto ist kein Passwort gesetzt.");
    const h = await passwortHash(pw, k.pw_salt);
    if (!gleich(h.hash, k.pw_hash)) throw new Fehler(401, "Benutzername oder Passwort stimmen nicht.");
    ctx.cookie = sitzungsCookie(await sitzungAnlegen(ctx.db, k.id), istHttps(ctx.request));
    await protokoll(ctx.db, k.name, "Angemeldet", "Konto", k.id).run();
    return { konto: kontoInfo(k) };
  },
  async abmelden(ctx) {
    const sid = cookieLesen(ctx.request, COOKIE);
    if (sid) await sql(ctx.db, "DELETE FROM np_sitzungen WHERE id = ?", sid).run();
    ctx.cookie = sitzungsCookie(null, istHttps(ctx.request));
    return { abgemeldet: true };
  },

  // ----- Disposition / Personalverwaltung: lesen (kein automatischer Inhaltszugriff für Admin oder Zeitprüfung) -----
  async plan(ctx) {
    brauche(ctx, "dispo", "personal");
    return ladePlan(ctx);
  },

  // ----- Disposition: Einsätze -----
  async einsatzSpeichern(ctx, d) {
    brauche(ctx, "dispo");
    const plan = await ladePlan(ctx);
    const x = (d.einsatz ?? {}) as Row;
    const alt = x.id ? (plan.einsaetze.find((e) => e.id === x.id) ?? null) : null;
    if (x.id && !alt) throw new Fehler(404, "Diesen Einsatz gibt es nicht mehr.");
    if (alt && Number(x.version) !== alt.version) {
      throw new Fehler(409, "Der Dienst wurde inzwischen geändert. Bitte den neuen Stand ansehen und erneut speichern.");
    }
    const neu = einsatzAusEingabe(plan, x, alt);
    const person = plan.personen.find((p) => p.id === neu.person_id) as Person;
    bereichPruefen(ctx, person);
    if (alt) {
      const altPerson = plan.personen.find((p) => p.id === alt.person_id);
      if (altPerson) bereichPruefen(ctx, altPerson);
    }
    const probe = { ...plan, einsaetze: [...plan.einsaetze.filter((e) => e.id !== neu.id), neu] };
    const befunde = pruefeEinsatz(probe, neu);
    const sperren = befunde.filter((f) => f.schwere === "sperre");
    if (sperren.length) throw new Fehler(422, "Speichern nicht möglich. Eine als Sperre festgelegte Regel ist verletzt.", sperren.map((s) => s.text));
    const zeile = einsatzZeile(neu);
    if (alt) {
      const r = await ctx.db.batch([
        sql(
          ctx.db,
          `UPDATE np_einsaetze SET person_id=?, bedarf_id=?, datum=?, standort_id=?, saal_id=?, taetigkeit=?, start=?, ende=?, ende_art=?, ende_datum=?, status=?, pruefen_grund=?, einarbeitung=?, betreuer_id=?, abschnitte=?, notiz=?, version=version+1, geaendert=? WHERE id=? AND version=?`,
          zeile.person_id, zeile.bedarf_id, zeile.datum, zeile.standort_id, zeile.saal_id, zeile.taetigkeit, zeile.start, zeile.ende,
          zeile.ende_art, zeile.ende_datum, zeile.status, zeile.pruefen_grund, zeile.einarbeitung, zeile.betreuer_id, zeile.abschnitte,
          zeile.notiz, zeile.geaendert, alt.id, alt.version,
        ),
      ]);
      if (!r[0]?.meta?.changes) throw new Fehler(409, "Der Dienst wurde inzwischen geändert. Bitte den neuen Stand ansehen und erneut speichern.");
      await protokoll(ctx.db, kName(ctx), "Einsatz geändert", "Einsatz", alt.id, aenderungsText(alt, neu, plan.personen)).run();
    } else {
      await ctx.db.batch([
        einfuegen(ctx.db, "np_einsaetze", zeile),
        protokoll(ctx.db, kName(ctx), "Einsatz angelegt", "Einsatz", neu.id, aenderungsText(null, neu, plan.personen)),
      ]);
    }
    return { einsatz: neu, befunde };
  },
  async einsatzEntfernen(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "den Einsatz", 60);
    const alt = await eins(ctx.db, "SELECT * FROM np_einsaetze WHERE id = ?", id);
    if (!alt) throw new Fehler(404, "Diesen Einsatz gibt es nicht mehr.");
    const person = await eins(ctx.db, "SELECT * FROM np_personen WHERE id = ?", alt.person_id);
    if (person) bereichPruefen(ctx, mapPerson(person));
    const version = ganzzahl(d.version, "Version", 1, 1000000);
    const r = await ctx.db.batch([
      sql(ctx.db, "DELETE FROM np_einsaetze WHERE id = ? AND version = ?", id, version),
      sql(ctx.db, "UPDATE np_antraege SET status = 'ungueltig', geaendert = ? WHERE (einsatz_a = ? OR einsatz_b = ?) AND status IN ('angeboten','beantragt','zur_freigabe')", jetzt(), id, id),
      protokoll(ctx.db, kName(ctx), "Zuordnung entfernt", "Einsatz", id, `${person?.name ?? ""}, ${datumLang(alt.datum)}. Der Bedarf bleibt bestehen.`),
    ]);
    if (!r[0]?.meta?.changes) throw new Fehler(409, "Der Dienst wurde inzwischen geändert. Bitte neu laden.");
    return { vorher: mapEinsatz(alt) };
  },
  async einsatzWiederherstellen(ctx, d) {
    brauche(ctx, "dispo");
    const plan = await ladePlan(ctx);
    const x = (d.einsatz ?? {}) as Row;
    const id = text(x.id, "den Einsatz", 60);
    if (plan.einsaetze.some((e) => e.id === id)) throw new Fehler(409, "Dieser Einsatz existiert bereits.");
    const neu = { ...einsatzAusEingabe(plan, x, null), id, version: ganzzahl(x.version ?? 1, "Version", 1, 1000000) + 1 };
    const person = plan.personen.find((p) => p.id === neu.person_id);
    if (person) bereichPruefen(ctx, person);
    await ctx.db.batch([
      einfuegen(ctx.db, "np_einsaetze", einsatzZeile(neu)),
      protokoll(ctx.db, kName(ctx), "Einsatz wiederhergestellt", "Einsatz", id, "Rückgängig gemacht"),
    ]);
    return { einsatz: neu };
  },

  // ----- Programme und Bedarf -----
  async programmSpeichern(ctx, d) {
    brauche(ctx, "dispo");
    const x = (d.programm ?? {}) as Row;
    const tag = datum(x.datum);
    const standort_id = text(x.standort_id, "einen Standort", 40);
    if (!(await eins(ctx.db, "SELECT id FROM np_standorte WHERE id = ?", standort_id))) throw new Fehler(400, "Den Standort gibt es nicht.");
    const saal_id = optText(x.saal_id, "Saal", 40);
    if (saal_id) {
      const s = await eins(ctx.db, "SELECT standort_id FROM np_saele WHERE id = ?", saal_id);
      if (!s || s.standort_id !== standort_id) throw new Fehler(400, "Der Saal gehört nicht zu diesem Standort.");
    }
    const art = auswahl(x.art, "Art", ["wiederkehrend", "einzeltermin"] as const);
    const op_start = optUhr(x.op_start, "den OP-Beginn");
    const op_ende = optUhr(x.op_ende, "das OP-Ende");
    if (op_start && op_ende && minuten(op_ende) <= minuten(op_start)) throw new Fehler(400, "Das OP-Ende muss nach dem OP-Beginn liegen.");
    const status = auswahl(x.status ?? "angefragt", "Status", ["ungeklaert", "angefragt", "bestaetigt"] as const);
    const meldung = optText(x.meldung, "Meldung", 300) ?? "";
    const t = jetzt();
    if (x.id) {
      const alt = await eins(ctx.db, "SELECT * FROM np_programme WHERE id = ?", x.id);
      if (!alt) throw new Fehler(404, "Dieses Programm gibt es nicht mehr.");
      const zeitGeaendert = alt.op_start !== op_start || alt.op_ende !== op_ende || alt.datum !== tag;
      const st: D1PreparedStatement[] = [
        sql(
          ctx.db,
          "UPDATE np_programme SET datum=?, standort_id=?, saal_id=?, art=?, op_start=?, op_ende=?, status=?, meldung=?, absage_grund=CASE WHEN ?='abgesagt' THEN absage_grund ELSE '' END, version=version+1 WHERE id=? AND version=?",
          tag, standort_id, saal_id, art, op_start, op_ende, status, meldung, status, alt.id, ganzzahl(x.version, "Version", 1, 1000000),
        ),
      ];
      if (alt.op_ende !== op_ende) {
        // Regel „Endzeiten sind dann, wenn OP-Tag Ende ist“:
        // Bedarfe und Einsätze, die am OP-Ende hängen (offen_bis_op_ende oder exakt altes OP-Ende), folgen dem OP-Tag-Ende.
        st.push(sql(ctx.db, "UPDATE np_bedarfe SET ende=?, version=version+1 WHERE programm_id=?", op_ende, alt.id));
        if (op_ende) {
          st.push(
            sql(
              ctx.db,
              "UPDATE np_einsaetze SET ende=?, ende_art='fest', version=version+1, geaendert=? WHERE bedarf_id IN (SELECT id FROM np_bedarfe WHERE programm_id = ?) AND (ende_art='offen_bis_op_ende' OR ende IS ?) AND start < ?",
              op_ende, t, alt.id, alt.op_ende ?? null, op_ende,
            ),
          );
        } else {
          st.push(
            sql(
              ctx.db,
              "UPDATE np_einsaetze SET ende=NULL, ende_art='offen_bis_op_ende', version=version+1, geaendert=? WHERE bedarf_id IN (SELECT id FROM np_bedarfe WHERE programm_id = ?) AND ende IS ?",
              t, alt.id, alt.op_ende ?? null,
            ),
          );
        }
      }
      if (zeitGeaendert) {
        st.push(
          sql(
            ctx.db,
            "UPDATE np_einsaetze SET status='pruefen', pruefen_grund='OP-Zeit oder Tag des Programms geändert. Abweichende persönliche Zeit bitte prüfen.', version=version+1, geaendert=? WHERE bedarf_id IN (SELECT id FROM np_bedarfe WHERE programm_id = ?) AND ende_art='fest' AND ende IS NOT ?",
            t, alt.id, op_ende ?? null,
          ),
        );
      }
      st.push(protokoll(ctx.db, kName(ctx), "Programm geändert", "Programm", alt.id, zeitGeaendert ? `OP-Zeit auf ${op_start ?? "offen"} bis ${op_ende ?? "offen"} aktualisiert` : ""));
      const r = await ctx.db.batch(st);
      if (!r[0]?.meta?.changes) throw new Fehler(409, "Das Programm wurde inzwischen geändert. Bitte neu laden.");
      return { id: alt.id, markiert: zeitGeaendert };
    }
    const plan = await ladePlan(ctx);
    const id = neueId("pg");
    const st: D1PreparedStatement[] = [
      einfuegen(ctx.db, "np_programme", {
        id, datum: tag, standort_id, saal_id, art, op_start, op_ende, status, meldung, absage_grund: "", version: 1, quelle: "manuell", import_lauf: null,
      }),
    ];
    const bedarfIds: string[] = [];
    if (b(d.mitGrundbedarf) || d.mitGrundbedarf === true) {
      const pfStart = pflegeAnfangszeit(plan, saal_id, tag, op_start);
      const azStart = op_start ?? pfStart;
      for (const [rolle, bStart] of [["arzt", azStart], ["pflege", pfStart]] as const) {
        const bid = neueId("bd");
        bedarfIds.push(bid);
        st.push(
          einfuegen(ctx.db, "np_bedarfe", {
            id: bid, programm_id: id, datum: tag, standort_id, saal_id, rolle, anzahl: 1, start: bStart, ende: op_ende, quali: "",
            beschreibung: rolle === "pflege" ? "Pflegeplatz (Beginn laut Anfangszeiten Pflege · Ende = OP-Tag Ende)" : "Arztplatz (Ende = OP-Tag Ende)",
            version: 1, quelle: "manuell", import_lauf: null,
          }),
        );
      }
    }
    st.push(protokoll(ctx.db, kName(ctx), "Programm angelegt", "Programm", id, `${datumLang(tag)}`));
    await ctx.db.batch(st);
    return { id, bedarfIds };
  },
  async programmAbsagen(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "das Programm", 60);
    const grund = text(d.grund, "einen Grund", 300);
    const t = jetzt();
    const r = await ctx.db.batch([
      sql(ctx.db, "UPDATE np_programme SET status='abgesagt', absage_grund=?, version=version+1 WHERE id=? AND version=?", grund, id, ganzzahl(d.version, "Version", 1, 1000000)),
      sql(
        ctx.db,
        "UPDATE np_einsaetze SET status='pruefen', pruefen_grund=?, version=version+1, geaendert=? WHERE bedarf_id IN (SELECT id FROM np_bedarfe WHERE programm_id = ?)",
        `Programm abgesagt (${grund}). Bitte prüfen. Nicht automatisch freigestellt.`,
        t,
        id,
      ),
      protokoll(ctx.db, kName(ctx), "Programm abgesagt", "Programm", id, grund),
    ]);
    if (!r[0]?.meta?.changes) throw new Fehler(409, "Das Programm wurde inzwischen geändert. Bitte neu laden.");
    return { markiert: r[1]?.meta?.changes ?? 0 };
  },
  async programmEntfernen(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "das Programm", 60);
    const n1 = await eins(ctx.db, "SELECT COUNT(*) AS n FROM np_einsaetze WHERE bedarf_id IN (SELECT id FROM np_bedarfe WHERE programm_id = ?)", id);
    if (Number(n1?.n ?? 0) > 0) throw new Fehler(409, "Zu diesem Programm sind noch Einsätze zugeordnet. Bitte zuerst austragen oder absagen.");
    await ctx.db.batch([
      sql(ctx.db, "DELETE FROM np_bedarfe WHERE programm_id = ?", id),
      sql(ctx.db, "DELETE FROM np_programme WHERE id = ?", id),
      protokoll(ctx.db, kName(ctx), "Programm entfernt", "Programm", id, ""),
    ]);
    return { entfernt: true };
  },
  async bedarfSpeichern(ctx, d) {
    brauche(ctx, "dispo");
    const x = (d.bedarf ?? {}) as Row;
    const tag = datum(x.datum);
    const standort_id = text(x.standort_id, "einen Standort", 40);
    const saal_id = optText(x.saal_id, "Saal", 40);
    const programm_id = optText(x.programm_id, "Programm", 60);
    if (programm_id) {
      const p = await eins(ctx.db, "SELECT * FROM np_programme WHERE id = ?", programm_id);
      if (!p || p.datum !== tag || p.standort_id !== standort_id) throw new Fehler(400, "Programm und Bedarf passen nicht zusammen.");
    }
    const rolle = auswahl(x.rolle, "Rolle", ["arzt", "pflege", "awr", "sonstiges"] as const);
    const anzahl = ganzzahl(x.anzahl, "Anzahl", 1, 10);
    const start = uhr(x.start, "den Beginn der Abdeckung");
    const ende = optUhr(x.ende, "das Ende der Abdeckung");
    if (ende && minuten(ende) <= minuten(start)) throw new Fehler(400, "Das Ende der Abdeckung muss nach dem Beginn liegen.");
    const quali = optText(x.quali, "Qualifikation", 80) ?? "";
    const beschreibung = optText(x.beschreibung, "Beschreibung", 200) ?? "";
    if (x.id) {
      const r = await ctx.db.batch([
        sql(ctx.db, "UPDATE np_bedarfe SET datum=?, standort_id=?, saal_id=?, programm_id=?, rolle=?, anzahl=?, start=?, ende=?, quali=?, beschreibung=?, version=version+1 WHERE id=? AND version=?",
          tag, standort_id, saal_id, programm_id, rolle, anzahl, start, ende, quali, beschreibung, x.id, ganzzahl(x.version, "Version", 1, 1000000)),
        protokoll(ctx.db, kName(ctx), "Bedarf geändert", "Bedarf", x.id, `${rolle}, Anzahl ${anzahl}, ${start} bis ${ende ?? "offen"}`),
      ]);
      if (!r[0]?.meta?.changes) throw new Fehler(409, "Der Bedarf wurde inzwischen geändert. Bitte neu laden.");
      return { id: x.id };
    }
    const id = neueId("bd");
    await ctx.db.batch([
      einfuegen(ctx.db, "np_bedarfe", { id, programm_id, datum: tag, standort_id, saal_id, rolle, anzahl, start, ende, quali, beschreibung, version: 1, quelle: "manuell", import_lauf: null }),
      protokoll(ctx.db, kName(ctx), "Bedarf angelegt", "Bedarf", id, `${rolle}, Anzahl ${anzahl}`),
    ]);
    return { id };
  },
  async bedarfEntfernen(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "den Bedarf", 60);
    const c = await eins(ctx.db, "SELECT COUNT(*) AS n FROM np_einsaetze WHERE bedarf_id = ?", id);
    if (Number(c?.n ?? 0) > 0) throw new Fehler(409, "Diesem Bedarf sind noch Einsätze zugeordnet. Bitte zuerst austragen.");
    await ctx.db.batch([sql(ctx.db, "DELETE FROM np_bedarfe WHERE id = ?", id), protokoll(ctx.db, kName(ctx), "Bedarf entfernt", "Bedarf", id)]);
    return { entfernt: true };
  },

  // ----- Personal: Stammdaten, Verfügbarkeit, Abwesenheit, Wünsche -----
  async personSpeichern(ctx, d) {
    brauche(ctx, "dispo", "personal");
    const x = (d.person ?? {}) as Row;
    const name = text(x.name, "einen Namen", 80);
    const kuerzel = text(x.kuerzel, "ein Kürzel", 8).toUpperCase();
    const typ = auswahl(x.typ, "Berufsgruppe", ["arzt", "pflege", "studierend"] as const);
    if (!hat(ctx, "personal")) bereichPruefen(ctx, { id: "", name, kuerzel, typ, bezeichnung: "", aktiv: true, quali: [] });
    const bezeichnung = optText(x.bezeichnung, "Bezeichnung", 80) ?? "";
    const quali = (Array.isArray(x.quali) ? x.quali : []).slice(0, 10).map((q: Row) => ({
      code: text(q.code, "die Qualifikation", 60),
      status: auswahl(q.status, "Qualifikationsstatus", ["bestaetigt", "abgelaufen", "unbekannt"] as const),
      bis: q.bis ? datum(q.bis, "das Gültigkeitsdatum") : null,
    }));
    const aktiv = x.aktiv === false || x.aktiv === 0 ? 0 : 1;
    if (x.id) {
      await ctx.db.batch([
        sql(ctx.db, "UPDATE np_personen SET name=?, kuerzel=?, typ=?, bezeichnung=?, quali=?, aktiv=? WHERE id=?", name, kuerzel, typ, bezeichnung, JSON.stringify(quali), aktiv, x.id),
        protokoll(ctx.db, kName(ctx), aktiv ? "Person geändert" : "Person deaktiviert", "Person", x.id, name),
      ]);
      return { id: x.id };
    }
    const id = neueId("p");
    await ctx.db.batch([
      einfuegen(ctx.db, "np_personen", { id, name, kuerzel, typ, bezeichnung, aktiv, quali: JSON.stringify(quali) }),
      protokoll(ctx.db, kName(ctx), "Person angelegt", "Person", id, name),
    ]);
    return { id };
  },
  async verfuegbarkeitSpeichern(ctx, d) {
    const x = (d.verfuegbarkeit ?? {}) as Row;
    let person_id: string;
    let quelle = "disposition";
    if (hat(ctx, "dispo")) {
      person_id = text(x.person_id, "eine Person", 40);
      const pr = await eins(ctx.db, "SELECT * FROM np_personen WHERE id = ?", person_id);
      if (!pr) throw new Fehler(400, "Die Person gibt es nicht.");
      bereichPruefen(ctx, mapPerson(pr));
    } else {
      person_id = eigenePerson(ctx);
      quelle = "mitarbeitende";
    }
    const start = optUhr(x.start, "den Beginn");
    const ende = optUhr(x.ende, "das Ende");
    if (start && ende && minuten(ende) <= minuten(start)) throw new Fehler(400, "Das Ende muss nach dem Beginn liegen.");
    const id = neueId("vf");
    await ctx.db.batch([
      einfuegen(ctx.db, "np_verfuegbarkeit", {
        id, person_id, datum: datum(x.datum), start, ende,
        art: auswahl(x.art, "Art", ["verfuegbar", "nicht_verfuegbar", "ungeklaert"] as const), quelle, notiz: optText(x.notiz, "Notiz", 200) ?? "",
      }),
      protokoll(ctx.db, kName(ctx), "Verfügbarkeit erfasst", "Verfügbarkeit", id, ""),
    ]);
    return { id };
  },
  async verfuegbarkeitEntfernen(ctx, d) {
    const id = text(d.id, "den Eintrag", 60);
    if (hat(ctx, "dispo")) await sql(ctx.db, "DELETE FROM np_verfuegbarkeit WHERE id = ?", id).run();
    else await sql(ctx.db, "DELETE FROM np_verfuegbarkeit WHERE id = ? AND person_id = ?", id, eigenePerson(ctx)).run();
    return { entfernt: true };
  },
  async abwesenheitSpeichern(ctx, d) {
    const x = (d.abwesenheit ?? {}) as Row;
    const von = datum(x.von, "den Beginn");
    const bis = datum(x.bis, "das Ende");
    if (bis < von) throw new Fehler(400, "Das Ende darf nicht vor dem Beginn liegen.");
    let person_id: string;
    let status: string;
    let grund = optText(x.grund, "Grund", 200) ?? "";
    if (hat(ctx, "dispo") || hat(ctx, "personal")) {
      person_id = text(x.person_id, "eine Person", 40);
      status = auswahl(x.status ?? "bestaetigt", "Status", ["beantragt", "bestaetigt", "abgelehnt"] as const);
      if (!hat(ctx, "personal")) grund = "";
    } else {
      person_id = eigenePerson(ctx);
      status = "beantragt";
    }
    const id = neueId("ab");
    await ctx.db.batch([
      einfuegen(ctx.db, "np_abwesenheiten", { id, person_id, von, bis, status, grund }),
      protokoll(ctx.db, kName(ctx), status === "beantragt" ? "Abwesenheit beantragt" : "Abwesenheit erfasst", "Abwesenheit", id, ""),
    ]);
    return { id };
  },
  async abwesenheitEntscheiden(ctx, d) {
    brauche(ctx, "dispo", "personal");
    const id = text(d.id, "den Eintrag", 60);
    const status = auswahl(d.status, "Status", ["bestaetigt", "abgelehnt"] as const);
    const a = await eins(ctx.db, "SELECT * FROM np_abwesenheiten WHERE id = ?", id);
    if (!a) throw new Fehler(404, "Diesen Eintrag gibt es nicht.");
    if (!hat(ctx, "personal")) {
      const pr = await eins(ctx.db, "SELECT * FROM np_personen WHERE id = ?", a.person_id);
      if (pr) bereichPruefen(ctx, mapPerson(pr));
    }
    await ctx.db.batch([
      sql(ctx.db, "UPDATE np_abwesenheiten SET status = ? WHERE id = ?", status, id),
      einfuegen(ctx.db, "np_meldungen", {
        id: neueId("me"), person_id: a.person_id, ereignis: `abwesenheit-${id}-${status}`,
        text: `Ihre Abwesenheit ${datumLang(a.von)} bis ${datumLang(a.bis)} wurde ${status === "bestaetigt" ? "bestätigt" : "abgelehnt"}.`, gelesen: 0, zeit: jetzt(),
      }, true),
      protokoll(ctx.db, kName(ctx), status === "bestaetigt" ? "Abwesenheit bestätigt" : "Abwesenheit abgelehnt", "Abwesenheit", id),
    ]);
    return { status };
  },
  async wunschStellen(ctx, d) {
    const person_id = eigenePerson(ctx);
    const x = (d.wunsch ?? {}) as Row;
    const id = neueId("wu");
    const typ = auswahl(x.typ, "Art", ["frei", "dienst", "standort"] as const);
    const standort_id = typ === "standort" ? text(x.standort_id, "einen Standort", 40) : null;
    await ctx.db.batch([
      einfuegen(ctx.db, "np_wuensche", {
        id, person_id, typ, datum: datum(x.datum), standort_id, text: optText(x.text, "Text", 200) ?? "", status: "offen", antwort: "", entschieden_von: null, erstellt: jetzt(),
      }),
      protokoll(ctx.db, kName(ctx), "Wunsch gestellt", "Wunsch", id),
    ]);
    return { id };
  },
  async wunschZurueckziehen(ctx, d) {
    const person_id = eigenePerson(ctx);
    const r = await sql(ctx.db, "UPDATE np_wuensche SET status='zurueckgezogen' WHERE id=? AND person_id=? AND status='offen'", text(d.id, "den Wunsch", 60), person_id).run();
    if (!r.meta.changes) throw new Fehler(409, "Nur offene eigene Wünsche können zurückgezogen werden.");
    return { ok: true };
  },
  async wunschEntscheiden(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "den Wunsch", 60);
    const status = d.genehmigen ? "genehmigt" : "abgelehnt";
    const antwort = optText(d.antwort, "Antwort", 300) ?? "";
    const w = await eins(ctx.db, "SELECT * FROM np_wuensche WHERE id = ?", id);
    if (!w || w.status !== "offen") throw new Fehler(409, "Der Wunsch ist nicht mehr offen.");
    const pr = await eins(ctx.db, "SELECT * FROM np_personen WHERE id = ?", w.person_id);
    if (pr) bereichPruefen(ctx, mapPerson(pr));
    await ctx.db.batch([
      sql(ctx.db, "UPDATE np_wuensche SET status=?, antwort=?, entschieden_von=? WHERE id=? AND status='offen'", status, antwort, kName(ctx), id),
      einfuegen(ctx.db, "np_meldungen", {
        id: neueId("me"), person_id: w.person_id, ereignis: `wunsch-${id}`,
        text: `Ihr Wunsch für ${datumLang(w.datum)} wurde ${status}.${antwort ? ` Antwort: ${antwort}` : ""}`, gelesen: 0, zeit: jetzt(),
      }, true),
      protokoll(ctx.db, kName(ctx), `Wunsch ${status}`, "Wunsch", id),
    ]);
    return { status };
  },

  // ----- Anweisungen und Kommentare -----
  async anweisungSpeichern(ctx, d) {
    brauche(ctx, "dispo");
    const ziel_typ = auswahl(d.ziel_typ, "Ziel", ["person", "einsatz", "standort", "team"] as const);
    const ziel_id = ziel_typ === "team" ? "alle" : text(d.ziel_id, "das Ziel", 60);
    const inhalt = text(d.text, "einen Text", 1000);
    const t = jetzt();
    let id = d.id ? text(d.id, "die Anweisung", 60) : neueId("an");
    let version = 1;
    if (d.id) {
      const alt = await eins(ctx.db, "SELECT * FROM np_anweisungen WHERE id = ?", id);
      if (!alt) throw new Fehler(404, "Diese Anweisung gibt es nicht.");
      version = Number(alt.version) + 1;
      await sql(ctx.db, "UPDATE np_anweisungen SET text=?, version=?, autor_name=?, geaendert=?, aktiv=1 WHERE id=?", inhalt, version, kName(ctx), t, id).run();
    } else {
      await einfuegen(ctx.db, "np_anweisungen", { id, ziel_typ, ziel_id, text: inhalt, version, autor_name: kName(ctx), geaendert: t, aktiv: 1 }).run();
    }
    // Empfänger bestimmen und je Empfänger genau eine Meldung zu dieser Version
    let empfaenger: string[] = [];
    if (ziel_typ === "person") empfaenger = [ziel_id];
    else if (ziel_typ === "einsatz") empfaenger = (await alle(ctx.db, "SELECT person_id FROM np_einsaetze WHERE id = ?", ziel_id)).map((r) => r.person_id);
    else if (ziel_typ === "standort") empfaenger = (await alle(ctx.db, "SELECT DISTINCT person_id FROM np_einsaetze WHERE standort_id = ?", ziel_id)).map((r) => r.person_id);
    else empfaenger = (await alle(ctx.db, "SELECT id FROM np_personen WHERE aktiv = 1")).map((r) => r.id);
    const st: D1PreparedStatement[] = empfaenger.map((pid) =>
      einfuegen(ctx.db, "np_meldungen", {
        id: neueId("me"), person_id: pid, ereignis: `anweisung-${id}-v${version}`,
        text: version > 1 ? "Eine Dienstanweisung wurde geändert. Bitte neu lesen und bestätigen." : "Neue Dienstanweisung. Bitte lesen.", gelesen: 0, zeit: t,
      }, true),
    );
    st.push(protokoll(ctx.db, kName(ctx), version > 1 ? "Anweisung geändert" : "Anweisung erstellt", "Anweisung", id, `Version ${version}`));
    await ctx.db.batch(st);
    return { id, version };
  },
  async anweisungDeaktivieren(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "die Anweisung", 60);
    await ctx.db.batch([sql(ctx.db, "UPDATE np_anweisungen SET aktiv = 0 WHERE id = ?", id), protokoll(ctx.db, kName(ctx), "Anweisung beendet", "Anweisung", id)]);
    return { ok: true };
  },
  async kommentarHinzufuegen(ctx, d) {
    if (!ctx.konto) throw new Fehler(401, "Bitte zuerst anmelden.");
    const einsatz_id = text(d.einsatz_id, "den Einsatz", 60);
    const inhalt = text(d.text, "einen Text", 1000);
    const e = await eins(ctx.db, "SELECT * FROM np_einsaetze WHERE id = ?", einsatz_id);
    if (!e) throw new Fehler(404, "Diesen Einsatz gibt es nicht.");
    const istDispo = hat(ctx, "dispo");
    if (!istDispo) {
      const pid = eigenePerson(ctx);
      const v = await letzteVersion(ctx.db);
      const veroeffentlichtEigen = v?.daten.einsaetze.some((x) => x.id === einsatz_id && x.person_id === pid) ?? false;
      if (!veroeffentlichtEigen && e.person_id !== pid) throw new Fehler(403, "Kommentare nur zu eigenen veröffentlichten Einsätzen.");
      if (!veroeffentlichtEigen) throw new Fehler(403, "Dieser Einsatz ist noch nicht veröffentlicht.");
    }
    const id = neueId("ko");
    const st: D1PreparedStatement[] = [
      einfuegen(ctx.db, "np_kommentare", {
        id, einsatz_id, autor_id: ctx.konto.id, autor_name: ctx.konto.name, autor_rolle: istDispo ? "Disposition" : "Mitarbeitende", text: inhalt, zeit: jetzt(),
      }),
    ];
    if (istDispo) {
      st.push(einfuegen(ctx.db, "np_meldungen", {
        id: neueId("me"), person_id: e.person_id, ereignis: `kommentar-${id}`, text: `Neue Antwort der Disposition zu Ihrem Dienst am ${datumLang(e.datum)}.`, gelesen: 0, zeit: jetzt(),
      }, true));
    }
    await ctx.db.batch(st);
    return { id };
  },

  // ----- Veröffentlichung, Versionen, Protokoll -----
  async veroeffentlichen(ctx, d) {
    brauche(ctx, "freigabe");
    const notiz = optText(d.notiz, "Notiz", 300) ?? "";
    const t = jetzt();
    const [pr, bd, es] = await ctx.db.batch<Row>([
      sql(ctx.db, "SELECT * FROM np_programme"),
      sql(ctx.db, "SELECT * FROM np_bedarfe"),
      sql(ctx.db, "SELECT * FROM np_einsaetze"),
    ]);
    const daten = {
      programme: (pr.results ?? []).map(mapProgramm),
      bedarfe: (bd.results ?? []).map(mapBedarf),
      einsaetze: (es.results ?? []).map(mapEinsatz),
    };
    const vor = await letzteVersion(ctx.db);
    const nummer = (vor?.nummer ?? 0) + 1;
    const sig = (liste: Einsatz[], pid: string) =>
      liste.filter((e) => e.person_id === pid).map((e) => `${e.id}:${e.version}`).sort().join("|");
    const personen = new Set([...daten.einsaetze.map((e) => e.person_id), ...(vor?.daten.einsaetze ?? []).map((e) => e.person_id)]);
    const betroffen = [...personen].filter((pid) => sig(daten.einsaetze, pid) !== sig(vor?.daten.einsaetze ?? [], pid));
    const id = neueId("vs");
    const st: D1PreparedStatement[] = [
      einfuegen(ctx.db, "np_versionen", { id, nummer, zeit: t, autor_name: kName(ctx), notiz, daten: JSON.stringify(daten) }),
      protokoll(ctx.db, kName(ctx), "Plan veröffentlicht", "Plan", id, `Version ${nummer}${notiz ? `: ${notiz}` : ""}`),
      ...betroffen.map((pid) =>
        einfuegen(ctx.db, "np_meldungen", {
          id: neueId("me"), person_id: pid, ereignis: `version-${nummer}`,
          text: `Planstand Version ${nummer} veröffentlicht. Ihre Dienste haben sich geändert.`, gelesen: 0, zeit: t,
        }, true),
      ),
    ];
    await ctx.db.batch(st);
    return { nummer, zeit: t, benachrichtigt: betroffen.length };
  },
  async versionen(ctx) {
    brauche(ctx, "dispo");
    const rows = await alle(ctx.db, "SELECT id, nummer, zeit, autor_name, notiz, daten FROM np_versionen ORDER BY nummer DESC");
    return rows.map((r) => {
      const dd = j<{ einsaetze: unknown[]; programme: unknown[] }>(r.daten, { einsaetze: [], programme: [] });
      return { id: r.id, nummer: Number(r.nummer), zeit: r.zeit, autor_name: r.autor_name, notiz: r.notiz, einsaetze: dd.einsaetze.length, programme: dd.programme.length };
    });
  },
  async protokollListe(ctx, d) {
    brauche(ctx, "dispo", "admin");
    const limit = ganzzahl(d.limit ?? 200, "Anzahl", 1, 1000);
    const rows = await alle(ctx.db, "SELECT * FROM np_protokoll ORDER BY id DESC LIMIT ?", limit);
    const technisch = !hat(ctx, "dispo");
    return rows.map((r) => ({ id: r.id, zeit: r.zeit, konto_name: r.konto_name, aktion: r.aktion, objekt: r.objekt, objekt_id: r.objekt_id, details: technisch ? "" : r.details }));
  },

  // ----- Regeln, Vorlagen, Funktionen -----
  async regelSetzen(ctx, d) {
    brauche(ctx, "dispo");
    const code = text(d.code, "die Regel", 40);
    const def = REGELN.find((r) => r.code === code);
    if (!def) throw new Fehler(400, "Diese Regel gibt es nicht.");
    const modus = auswahl(d.modus, "Modus", def.modi);
    await ctx.db.batch([
      sql(ctx.db, "INSERT INTO np_regeln (code, modus, geaendert_von, geaendert) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET modus=excluded.modus, geaendert_von=excluded.geaendert_von, geaendert=excluded.geaendert", code, modus, kName(ctx), jetzt()),
      protokoll(ctx.db, kName(ctx), "Regel festgelegt", "Regel", code, modus),
    ]);
    return { code, modus };
  },
  async vorlageSpeichern(ctx, d) {
    brauche(ctx, "dispo");
    const x = (d.vorlage ?? {}) as Row;
    const ende_art = auswahl(x.ende_art, "Endart", ENDE_ARTEN);
    const id = x.id ? text(x.id, "die Vorlage", 60) : neueId("vl");
    const zeile = {
      id, name: text(x.name, "einen Namen", 80), taetigkeit: auswahl(x.taetigkeit, "Tätigkeit", TAETIGKEITEN),
      start: uhr(x.start, "den Beginn"), ende: ende_art === "fest" ? uhr(x.ende, "das Ende") : null, ende_art,
    };
    await sql(ctx.db, "INSERT OR REPLACE INTO np_vorlagen (id, name, taetigkeit, start, ende, ende_art) VALUES (?, ?, ?, ?, ?, ?)", zeile.id, zeile.name, zeile.taetigkeit, zeile.start, zeile.ende, zeile.ende_art).run();
    return { id };
  },
  async vorlageEntfernen(ctx, d) {
    brauche(ctx, "dispo");
    await sql(ctx.db, "DELETE FROM np_vorlagen WHERE id = ?", text(d.id, "die Vorlage", 60)).run();
    return { ok: true };
  },
  async funktionSetzen(ctx, d) {
    brauche(ctx, "admin", "freigabe");
    const schluessel = auswahl(d.schluessel, "Funktion", ["tausch", "uebernahme", "boerse", "lesebestaetigung"] as const);
    const f = await funktionen(ctx.db);
    f[schluessel] = !!d.an;
    await ctx.db.batch([metaSetzen(ctx.db, "funktionen", JSON.stringify(f)), protokoll(ctx.db, kName(ctx), `Funktion ${d.an ? "eingeschaltet" : "ausgeschaltet"}`, "Funktion", schluessel)]);
    return f;
  },

  // ----- Tausch, Übernahme, Börse: Disposition -----
  async antragEntscheiden(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "den Antrag", 60);
    const begr = optText(d.text, "Begründung", 300) ?? "";
    const a = await eins(ctx.db, "SELECT * FROM np_antraege WHERE id = ?", id);
    if (!a) throw new Fehler(404, "Diesen Antrag gibt es nicht.");
    const antrag = mapAntrag(a);
    if (antrag.status !== "zur_freigabe") throw new Fehler(409, "Der Antrag wartet nicht auf eine Entscheidung.");
    const t = jetzt();
    const meldung = (pid: string | null, txt: string) =>
      pid ? einfuegen(ctx.db, "np_meldungen", { id: neueId("me"), person_id: pid, ereignis: `antrag-${id}-${t}`, text: txt, gelesen: 0, zeit: t }, true) : null;
    const nurNichtNull = (l: (D1PreparedStatement | null)[]) => l.filter((x): x is D1PreparedStatement => !!x);

    if (!d.genehmigen) {
      await ctx.db.batch(nurNichtNull([
        sql(ctx.db, "UPDATE np_antraege SET status='abgelehnt', entscheidung=?, entschieden_von=?, geaendert=? WHERE id=? AND status='zur_freigabe'", begr || "Abgelehnt", kName(ctx), t, id),
        meldung(antrag.anbieter_id, `Ihr Antrag (${antrag.art}) wurde abgelehnt. Der bisherige Plan bleibt gültig.`),
        meldung(antrag.interessent_id, `Der Antrag (${antrag.art}) wurde abgelehnt. Der bisherige Plan bleibt gültig.`),
        protokoll(ctx.db, kName(ctx), "Antrag abgelehnt", "Tausch", id, begr),
      ]));
      return { status: "abgelehnt" };
    }

    const plan = await ladePlan(ctx);
    const ungueltig = async (grund: string) => {
      await ctx.db.batch(nurNichtNull([
        sql(ctx.db, "UPDATE np_antraege SET status='ungueltig', entscheidung=?, entschieden_von=?, geaendert=? WHERE id=?", grund, kName(ctx), t, id),
        meldung(antrag.anbieter_id, "Ein Antrag ist ungültig geworden, weil sich der Plan inzwischen geändert hat."),
        meldung(antrag.interessent_id, "Ein Antrag ist ungültig geworden, weil sich der Plan inzwischen geändert hat."),
        protokoll(ctx.db, kName(ctx), "Antrag ungültig", "Tausch", id, grund),
      ]));
      throw new Fehler(409, `Freigabe nicht möglich: ${grund} Der Antrag ist jetzt als ungültig markiert und muss neu gestellt werden.`);
    };

    if (antrag.art === "boerse") {
      const bd = plan.bedarfe.find((x) => x.id === antrag.bedarf_id);
      const p = plan.personen.find((x) => x.id === antrag.interessent_id);
      if (!bd || !p) return ungueltig("Bedarf oder Person gibt es nicht mehr.");
      bereichPruefen(ctx, p);
      const start = uhr(d.start ?? bd.start, "den Dienstbeginn");
      const endeArt = auswahl(d.ende_art ?? (bd.ende ? "fest" : "offen_bis_op_ende"), "Endart", ENDE_ARTEN);
      const ende = endeArt === "fest" ? uhr(d.ende ?? bd.ende, "das Dienstende") : null;
      const neu = einsatzAusEingabe(plan, {
        person_id: p.id, bedarf_id: bd.id, datum: bd.datum, standort_id: bd.standort_id, saal_id: bd.saal_id,
        taetigkeit: bd.rolle === "awr" ? "awr" : "op", start, ende, ende_art: endeArt, status: "geplant",
      }, null);
      const probe = { ...plan, einsaetze: [...plan.einsaetze, neu] };
      const sperren = pruefeEinsatz(probe, neu).filter((f) => f.schwere === "sperre");
      if (sperren.length) throw new Fehler(422, "Freigabe nicht möglich.", sperren.map((s) => s.text));
      try {
        await ctx.db.batch([
          waechter(ctx.db, "(SELECT COUNT(*) FROM np_einsaetze WHERE bedarf_id = ?) < (SELECT anzahl FROM np_bedarfe WHERE id = ?)", bd.id, bd.id),
          einfuegen(ctx.db, "np_einsaetze", einsatzZeile(neu)),
          sql(ctx.db, "UPDATE np_antraege SET status='genehmigt', entscheidung=?, entschieden_von=?, geaendert=? WHERE id=?", begr || "Genehmigt", kName(ctx), t, id),
          sql(ctx.db, "UPDATE np_antraege SET status='abgelehnt', entscheidung='Platz bereits vergeben', geaendert=? WHERE art='boerse' AND bedarf_id=? AND id<>? AND status IN ('zur_freigabe','beantragt') AND (SELECT COUNT(*) FROM np_einsaetze WHERE bedarf_id = ?) >= (SELECT anzahl FROM np_bedarfe WHERE id = ?)", t, bd.id, id, bd.id, bd.id),
          ...nurNichtNull([meldung(p.id, `Sie wurden für ${datumLang(bd.datum)} eingeplant. Sichtbar nach der nächsten Veröffentlichung.`)]),
          protokoll(ctx.db, kName(ctx), "Bewerbung genehmigt", "Tausch", id, `${p.name}, ${datumLang(bd.datum)}`),
        ]);
      } catch {
        await sql(ctx.db, "UPDATE np_antraege SET status='abgelehnt', entscheidung='Platz bereits vergeben', geaendert=? WHERE id=?", t, id).run();
        throw new Fehler(409, "Der Platz ist bereits vergeben. Der Antrag wurde abgelehnt.");
      }
      return { status: "genehmigt" };
    }

    const ea = plan.einsaetze.find((x) => x.id === antrag.einsatz_a);
    if (!ea || ea.version !== antrag.version_a || ea.person_id !== antrag.anbieter_id) {
      return ungueltig("Der angebotene Dienst wurde inzwischen geändert oder entfernt.");
    }
    const interessent = plan.personen.find((x) => x.id === antrag.interessent_id);
    const anbieter = plan.personen.find((x) => x.id === antrag.anbieter_id);
    if (!interessent || !anbieter) return ungueltig("Eine beteiligte Person gibt es nicht mehr.");
    bereichPruefen(ctx, anbieter);
    bereichPruefen(ctx, interessent);
    const neuA: Einsatz = { ...ea, person_id: interessent.id, version: ea.version + 1, geaendert: t };
    let neuB: Einsatz | null = null;
    let eb: Einsatz | undefined;
    if (antrag.art === "tausch") {
      eb = plan.einsaetze.find((x) => x.id === antrag.einsatz_b);
      if (!eb || eb.version !== antrag.version_b || eb.person_id !== antrag.interessent_id) {
        return ungueltig("Der Gegendienst wurde inzwischen geändert oder entfernt.");
      }
      neuB = { ...eb, person_id: anbieter.id, version: eb.version + 1, geaendert: t };
    }
    const probe = {
      ...plan,
      einsaetze: plan.einsaetze.map((x) => (x.id === neuA.id ? neuA : neuB && x.id === neuB.id ? neuB : x)),
    };
    const sperren = [...pruefeEinsatz(probe, neuA), ...(neuB ? pruefeEinsatz(probe, neuB) : [])].filter((f) => f.schwere === "sperre");
    if (sperren.length) throw new Fehler(422, "Freigabe nicht möglich. Nach dem Tausch wäre eine Sperr-Regel verletzt.", sperren.map((s) => s.text));
    const hinweise = [...pruefeEinsatz(probe, neuA), ...(neuB ? pruefeEinsatz(probe, neuB) : [])].filter((f) => f.schwere !== "sperre").map((f) => f.text);
    const st: D1PreparedStatement[] = [
      waechter(ctx.db, "EXISTS (SELECT 1 FROM np_einsaetze WHERE id = ? AND version = ? AND person_id = ?)", ea.id, ea.version, anbieter.id),
    ];
    if (eb && neuB) st.push(waechter(ctx.db, "EXISTS (SELECT 1 FROM np_einsaetze WHERE id = ? AND version = ? AND person_id = ?)", eb.id, eb.version, interessent.id));
    st.push(sql(ctx.db, "UPDATE np_einsaetze SET person_id=?, version=version+1, geaendert=? WHERE id=?", interessent.id, t, ea.id));
    if (eb && neuB) st.push(sql(ctx.db, "UPDATE np_einsaetze SET person_id=?, version=version+1, geaendert=? WHERE id=?", anbieter.id, t, eb.id));
    st.push(sql(ctx.db, "UPDATE np_antraege SET status='genehmigt', entscheidung=?, entschieden_von=?, geaendert=? WHERE id=?", begr || "Genehmigt", kName(ctx), t, id));
    st.push(sql(ctx.db, "UPDATE np_antraege SET status='ungueltig', entscheidung='Betroffener Dienst wurde durch einen anderen Antrag geändert', geaendert=? WHERE id<>? AND status IN ('angeboten','beantragt','zur_freigabe') AND (einsatz_a IN (?, ?) OR einsatz_b IN (?, ?))", t, id, ea.id, eb?.id ?? "", ea.id, eb?.id ?? ""));
    st.push(...nurNichtNull([
      meldung(anbieter.id, `Ihr ${antrag.art === "tausch" ? "Diensttausch" : "Übernahmeantrag"} wurde genehmigt. Sichtbar nach der nächsten Veröffentlichung.`),
      meldung(interessent.id, `Der ${antrag.art === "tausch" ? "Diensttausch" : "Übernahmeantrag"} wurde genehmigt. Sichtbar nach der nächsten Veröffentlichung.`),
    ]));
    st.push(protokoll(ctx.db, kName(ctx), antrag.art === "tausch" ? "Tausch genehmigt" : "Übernahme genehmigt", "Tausch", id, `${anbieter.name} und ${interessent.name}`));
    try {
      await ctx.db.batch(st);
    } catch {
      return ungueltig("Ein beteiligter Dienst wurde während der Freigabe geändert.");
    }
    return { status: "genehmigt", hinweise };
  },

  // ----- Import -----
  async importZuordnung(ctx, d) {
    brauche(ctx, "dispo");
    if (d.speichern) {
      const aliase = (d.aliase ?? {}) as Record<string, string>;
      const spalten = (d.spalten ?? {}) as Record<string, string>;
      const sauber = (o: Record<string, string>) =>
        Object.fromEntries(Object.entries(o).filter(([k, v]) => typeof k === "string" && typeof v === "string" && k.length <= 80 && v.length <= 40).slice(0, 300));
      await ctx.db.batch([
        metaSetzen(ctx.db, "import_aliase", JSON.stringify(sauber(aliase))),
        metaSetzen(ctx.db, "import_spalten", JSON.stringify(sauber(spalten))),
        protokoll(ctx.db, kName(ctx), "Importzuordnung gespeichert", "Import", null),
      ]);
    }
    return {
      aliase: j<Record<string, string>>(await metaLesen(ctx.db, "import_aliase"), {}),
      spalten: j<Record<string, string>>(await metaLesen(ctx.db, "import_spalten"), {}),
    };
  },
  async importListe(ctx) {
    brauche(ctx, "dispo");
    const rows = await alle(ctx.db, "SELECT * FROM np_importe ORDER BY zeit DESC");
    return rows.map((r) => ({ ...r, bericht: j(r.bericht, {}) }));
  },
  async importUebernehmen(ctx, d) {
    brauche(ctx, "dispo");
    const hash = text(d.hash, "den Dateihash", 80);
    const blatt = text(d.blatt, "das Blatt", 80);
    const dateiname = text(d.dateiname, "den Dateinamen", 200);
    const mapping_version = text(d.mapping_version, "die Zuordnungsversion", 80);
    const kandidaten = Array.isArray(d.kandidaten) ? (d.kandidaten as Row[]) : null;
    if (!kandidaten || kandidaten.length > 2000) throw new Fehler(400, "Die Importdaten sind ungültig.");
    const doppelt = await eins(ctx.db, "SELECT id FROM np_importe WHERE hash=? AND blatt=? AND mapping_version=? AND status='uebernommen'", hash, blatt, mapping_version);
    if (doppelt) throw new Fehler(409, "Diese Datei wurde mit derselben Zuordnung bereits übernommen. Es werden keine Duplikate angelegt.");
    const plan = await ladePlan(ctx);
    const lauf = neueId("im");
    const t = jetzt();
    const st: D1PreparedStatement[] = [];
    const programme: Programm[] = [...plan.programme];
    const bedarfe: Bedarf[] = [...plan.bedarfe];
    const einsaetze: Einsatz[] = [...plan.einsaetze];
    const uebernommen: string[] = [];
    const uebersprungen: string[] = [];
    // Erst alles prüfen, dann in einem Speichervorgang schreiben: Ein Fehler leert keinen Plan.
    for (const k of kandidaten.filter((x) => x.typ === "programm")) {
      const tag = datum(k.datum);
      const saal = plan.saele.find((s) => s.id === k.saal_id);
      if (!saal) throw new Fehler(400, `Zelle ${k.zelle}: Saal nicht zugeordnet.`);
      if (programme.some((p) => p.datum === tag && p.saal_id === saal.id)) {
        uebersprungen.push(`${k.zelle}: Programm existiert bereits`);
        continue;
      }
      const op_start = optUhr(k.op_start, "OP-Beginn");
      const op_ende = optUhr(k.op_ende, "OP-Ende");
      const pid = neueId("pg");
      const p: Programm = {
        id: pid, datum: tag, standort_id: saal.standort_id, saal_id: saal.id, art: "einzeltermin", op_start, op_ende, status: "ungeklaert",
        meldung: `Aus Excel übernommen (Zelle ${k.zelle}). Status bitte bestätigen.`.slice(0, 300),
        absage_grund: k.abgesagt ? `Laut Excel-Text „abgesagt“, Bestätigung offen` : "", version: 1, quelle: "import",
      };
      programme.push(p);
      st.push(einfuegen(ctx.db, "np_programme", { ...p, import_lauf: lauf }));
      if (op_start) {
        for (const rolle of ["arzt", "pflege"] as const) {
          const bd: Bedarf = {
            id: neueId("bd"), programm_id: pid, datum: tag, standort_id: saal.standort_id, saal_id: saal.id, rolle, anzahl: 1, start: op_start, ende: op_ende,
            quali: "", beschreibung: "Grundbesetzung aus bestätigter Regel (Import)", version: 1, quelle: "import",
          };
          bedarfe.push(bd);
          st.push(einfuegen(ctx.db, "np_bedarfe", { ...bd, import_lauf: lauf }));
        }
      }
      uebernommen.push(`${k.zelle}: Programm ${saal.name}, ${datumLang(tag)}`);
    }
    for (const k of kandidaten.filter((x) => x.typ === "einsatz")) {
      const tag = datum(k.datum);
      const saal = plan.saele.find((s) => s.id === k.saal_id);
      const person = plan.personen.find((p) => p.id === k.person_id);
      if (!saal || !person) throw new Fehler(400, `Zelle ${k.zelle}: Person oder Saal nicht zugeordnet.`);
      const start = uhr(k.start, `den Beginn (Zelle ${k.zelle})`);
      if (einsaetze.some((e) => e.person_id === person.id && e.datum === tag && e.saal_id === saal.id && e.start === start)) {
        uebersprungen.push(`${k.zelle}: Einsatz existiert bereits`);
        continue;
      }
      const endeArt = auswahl(k.ende_art ?? "unbekannt", "Endart", ENDE_ARTEN);
      const ende = endeArt === "fest" ? uhr(k.ende, `das Ende (Zelle ${k.zelle})`) : null;
      if (ende && minuten(ende) <= minuten(start)) throw new Fehler(400, `Zelle ${k.zelle}: Ende liegt vor dem Beginn.`);
      const rolleFrei = bedarfe.find(
        (bd) => bd.datum === tag && bd.saal_id === saal.id && passtAufRolle(person.typ, bd.rolle) && bd.rolle !== "sonstiges" &&
          einsaetze.filter((e) => e.bedarf_id === bd.id).length < bd.anzahl,
      );
      const e: Einsatz = {
        id: neueId("es"), person_id: person.id, bedarf_id: rolleFrei?.id ?? null, datum: tag, standort_id: saal.standort_id, saal_id: saal.id,
        taetigkeit: "op", start, ende, ende_art: endeArt, ende_datum: null, status: k.ungeklaert ? "ungeklaert" : "geplant", pruefen_grund: "",
        einarbeitung: !!k.einarbeitung, betreuer_id: null, abschnitte: [], notiz: `Excel ${k.zelle}: ${String(k.text ?? "").slice(0, 200)}`,
        version: 1, quelle: "import", import_lauf: lauf, geaendert: t,
      };
      einsaetze.push(e);
      st.push(einfuegen(ctx.db, "np_einsaetze", einsatzZeile(e)));
      uebernommen.push(`${k.zelle}: ${person.name}, ${saal.name}, ${datumLang(tag)}`);
    }
    const bericht = {
      quellzellen: Number(d.quellzellen ?? 0),
      kandidaten: Number(d.kandidatenGesamt ?? kandidaten.length),
      ungeklaert: Number(d.ungeklaert ?? 0),
      ausgeschlossen: Number(d.ausgeschlossen ?? 0),
      uebernommen,
      uebersprungen,
    };
    st.push(einfuegen(ctx.db, "np_importe", { id: lauf, hash, dateiname, blatt, mapping_version, zeit: t, konto_name: kName(ctx), status: "uebernommen", bericht: JSON.stringify(bericht) }));
    st.push(protokoll(ctx.db, kName(ctx), "Import übernommen", "Import", lauf, `${dateiname}, ${blatt}: ${uebernommen.length} übernommen, ${uebersprungen.length} übersprungen`));
    await ctx.db.batch(st);
    return { lauf, bericht };
  },
  async importZuruecknehmen(ctx, d) {
    brauche(ctx, "dispo");
    const id = text(d.id, "den Importlauf", 60);
    const lauf = await eins(ctx.db, "SELECT * FROM np_importe WHERE id = ? AND status = 'uebernommen'", id);
    if (!lauf) throw new Fehler(404, "Diesen übernommenen Import gibt es nicht.");
    const geaendert = await alle(ctx.db, "SELECT id FROM np_einsaetze WHERE import_lauf = ? AND version > 1", id);
    await ctx.db.batch([
      sql(ctx.db, "DELETE FROM np_einsaetze WHERE import_lauf = ? AND version = 1", id),
      sql(ctx.db, "DELETE FROM np_bedarfe WHERE import_lauf = ? AND version = 1 AND id NOT IN (SELECT bedarf_id FROM np_einsaetze WHERE bedarf_id IS NOT NULL)", id),
      sql(ctx.db, "DELETE FROM np_programme WHERE import_lauf = ? AND version = 1 AND id NOT IN (SELECT programm_id FROM np_bedarfe WHERE programm_id IS NOT NULL)", id),
      sql(ctx.db, "UPDATE np_importe SET status = 'zurueckgenommen' WHERE id = ?", id),
      protokoll(ctx.db, kName(ctx), "Import zurückgenommen", "Import", id, `${geaendert.length} später geänderte Einsätze bleiben erhalten`),
    ]);
    return { behalten: geaendert.length };
  },

  // ----- Demo -----
  async demoZuruecksetzen(ctx) {
    brauche(ctx, "dispo", "admin");
    await demoEinspielen(ctx.db, kName(ctx), false);
    return { ok: true };
  },

  // ----- Mitarbeiterportal -----
  async meinPlan(ctx) {
    const pid = eigenePerson(ctx);
    const v = await letzteVersion(ctx.db);
    const f = await funktionen(ctx.db);
    const [pe, st, sa, an, lb, me, wu, ab, vf, ta, ko] = await ctx.db.batch<Row>([
      sql(ctx.db, "SELECT * FROM np_personen"),
      sql(ctx.db, "SELECT * FROM np_standorte"),
      sql(ctx.db, "SELECT * FROM np_saele"),
      sql(ctx.db, "SELECT * FROM np_anweisungen WHERE aktiv = 1 ORDER BY geaendert DESC"),
      sql(ctx.db, "SELECT * FROM np_lesebest WHERE person_id = ?", pid),
      sql(ctx.db, "SELECT * FROM np_meldungen WHERE person_id = ? ORDER BY zeit DESC LIMIT 100", pid),
      sql(ctx.db, "SELECT * FROM np_wuensche WHERE person_id = ? ORDER BY datum", pid),
      sql(ctx.db, "SELECT * FROM np_abwesenheiten WHERE person_id = ? ORDER BY von", pid),
      sql(ctx.db, "SELECT * FROM np_verfuegbarkeit WHERE person_id = ? ORDER BY datum", pid),
      sql(ctx.db, "SELECT * FROM np_antraege ORDER BY geaendert DESC"),
      sql(ctx.db, "SELECT * FROM np_kommentare ORDER BY zeit"),
    ]);
    const personen = (pe.results ?? []).map(mapPerson);
    const ich = personen.find((p) => p.id === pid) as Person;
    const veroeffentlicht = v?.daten ?? { programme: [], bedarfe: [], einsaetze: [] };
    const meine = veroeffentlicht.einsaetze.filter((e) => e.person_id === pid);
    const meineIds = new Set(meine.map((e) => e.id));
    const meineStandorte = new Set(meine.map((e) => e.standort_id));
    const anweisungen = (an.results ?? []).map(mapAnweisung).filter(
      (a) =>
        a.ziel_typ === "team" ||
        (a.ziel_typ === "person" && a.ziel_id === pid) ||
        (a.ziel_typ === "einsatz" && meineIds.has(a.ziel_id)) ||
        (a.ziel_typ === "standort" && meineStandorte.has(a.ziel_id)),
    );
    const gruppe = (t: Person["typ"]) => (t === "arzt" ? "arzt" : "pflege");
    const alleAntraege = (ta.results ?? []).map(mapAntrag);
    const eigene = alleAntraege.filter((a) => a.anbieter_id === pid || a.interessent_id === pid);
    const angebote = alleAntraege.filter((a) => {
      if (a.status !== "angeboten" || a.anbieter_id === pid || !f[a.art]) return false;
      const anb = personen.find((p) => p.id === a.anbieter_id);
      return !!anb && gruppe(anb.typ) === gruppe(ich.typ);
    });
    const angebotsEinsaetze = veroeffentlicht.einsaetze.filter((e) => angebote.some((a) => a.einsatz_a === e.id) || eigene.some((a) => a.einsatz_a === e.id || a.einsatz_b === e.id));
    const heute = berlin(jetzt()).datum;
    const offenePlaetze = f.boerse
      ? veroeffentlicht.bedarfe
          .filter((bd) => bd.datum >= heute && passtAufRolle(ich.typ, bd.rolle))
          .filter((bd) => veroeffentlicht.einsaetze.filter((e) => e.bedarf_id === bd.id).length < bd.anzahl)
          .filter((bd) => {
            const pr = veroeffentlicht.programme.find((p) => p.id === bd.programm_id);
            return !pr || pr.status !== "abgesagt";
          })
      : [];
    const namen = new Set<string>([pid]);
    for (const a of [...eigene, ...angebote]) {
      if (a.anbieter_id) namen.add(a.anbieter_id);
      if (a.interessent_id) namen.add(a.interessent_id);
    }
    return {
      ich,
      version: v ? { nummer: v.nummer, zeit: v.zeit } : null,
      einsaetze: meine,
      programme: veroeffentlicht.programme.filter((p) => meine.some((e) => e.bedarf_id && veroeffentlicht.bedarfe.find((bd) => bd.id === e.bedarf_id)?.programm_id === p.id) || offenePlaetze.some((bd) => bd.programm_id === p.id)),
      bedarfe: veroeffentlicht.bedarfe.filter((bd) => meine.some((e) => e.bedarf_id === bd.id) || offenePlaetze.some((o) => o.id === bd.id)),
      offenePlaetze: offenePlaetze.map((bd) => bd.id),
      standorte: (st.results ?? []).map((x) => ({ id: x.id, name: x.name, hinweis: x.hinweis })),
      saele: (sa.results ?? []).map((x) => ({ id: x.id, standort_id: x.standort_id, name: x.name, kuerzel: x.kuerzel })),
      anweisungen,
      gelesen: (lb.results ?? []).map((x) => `${x.anweisung_id}:${x.version}`),
      meldungen: (me.results ?? []).map((x) => ({ id: x.id, text: x.text, gelesen: b(x.gelesen), zeit: x.zeit })),
      wuensche: (wu.results ?? []).map(mapWunsch),
      abwesenheiten: (ab.results ?? []).map((x) => mapAbw(x, true)),
      verfuegbarkeiten: (vf.results ?? []).map(mapVerf),
      antraege: eigene,
      angebote,
      angebotsEinsaetze,
      kommentare: (ko.results ?? []).map(mapKommentar).filter((k) => meineIds.has(k.einsatz_id)),
      personenNamen: personen.filter((p) => namen.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
      funktionen: f,
    };
  },
  async lesen(ctx, d) {
    const pid = eigenePerson(ctx);
    const id = text(d.anweisung_id, "die Anweisung", 60);
    const version = ganzzahl(d.version, "Version", 1, 100000);
    const a = await eins(ctx.db, "SELECT * FROM np_anweisungen WHERE id = ? AND aktiv = 1", id);
    if (!a || Number(a.version) !== version) throw new Fehler(409, "Diese Fassung ist nicht mehr aktuell. Bitte neu laden.");
    await einfuegen(ctx.db, "np_lesebest", { anweisung_id: id, version, person_id: pid, zeit: jetzt() }, true).run();
    return { ok: true };
  },
  async meldungGelesen(ctx, d) {
    const pid = eigenePerson(ctx);
    if (d.alle) await sql(ctx.db, "UPDATE np_meldungen SET gelesen = 1 WHERE person_id = ?", pid).run();
    else await sql(ctx.db, "UPDATE np_meldungen SET gelesen = 1 WHERE id = ? AND person_id = ?", text(d.id, "die Meldung", 60), pid).run();
    return { ok: true };
  },
  async antragStellen(ctx, d) {
    const pid = eigenePerson(ctx);
    const f = await funktionen(ctx.db);
    const art = auswahl(d.art, "Art", ["tausch", "uebernahme", "boerse"] as const);
    if (!f[art]) throw new Fehler(403, "Diese Funktion ist ausgeschaltet.");
    const t = jetzt();
    const id = neueId("ta");
    const v = await letzteVersion(ctx.db);
    if (art === "boerse") {
      const bedarf_id = text(d.bedarf_id, "den Platz", 60);
      const bd = v?.daten.bedarfe.find((x) => x.id === bedarf_id);
      const ich = await eins(ctx.db, "SELECT * FROM np_personen WHERE id = ?", pid);
      if (!bd || !ich || !passtAufRolle(ich.typ, bd.rolle)) throw new Fehler(403, "Auf diesen Platz können Sie sich nicht bewerben.");
      const schon = await eins(ctx.db, "SELECT id FROM np_antraege WHERE art='boerse' AND bedarf_id=? AND interessent_id=? AND status IN ('zur_freigabe','beantragt')", bedarf_id, pid);
      if (schon) throw new Fehler(409, "Sie haben sich bereits beworben.");
      await ctx.db.batch([
        einfuegen(ctx.db, "np_antraege", { id, art, anbieter_id: null, einsatz_a: null, version_a: null, interessent_id: pid, einsatz_b: null, version_b: null, bedarf_id, status: "zur_freigabe", zust_anbieter: 0, zust_interessent: 1, entscheidung: "", entschieden_von: null, erstellt: t, geaendert: t }),
        protokoll(ctx.db, kName(ctx), "Bewerbung auf offenen Platz", "Tausch", id),
      ]);
      return { id };
    }
    const einsatz_a = text(d.einsatz_a, "den Dienst", 60);
    const e = await eins(ctx.db, "SELECT * FROM np_einsaetze WHERE id = ? AND person_id = ?", einsatz_a, pid);
    if (!e || !v?.daten.einsaetze.some((x) => x.id === einsatz_a && x.person_id === pid)) throw new Fehler(403, "Nur eigene veröffentlichte Dienste können angeboten werden.");
    const offen = await eins(ctx.db, "SELECT id FROM np_antraege WHERE einsatz_a = ? AND status IN ('angeboten','beantragt','zur_freigabe')", einsatz_a);
    if (offen) throw new Fehler(409, "Für diesen Dienst läuft bereits ein Angebot.");
    await ctx.db.batch([
      einfuegen(ctx.db, "np_antraege", { id, art, anbieter_id: pid, einsatz_a, version_a: Number(e.version), interessent_id: null, einsatz_b: null, version_b: null, bedarf_id: null, status: "angeboten", zust_anbieter: 1, zust_interessent: 0, entscheidung: "", entschieden_von: null, erstellt: t, geaendert: t }),
      protokoll(ctx.db, kName(ctx), art === "tausch" ? "Dienst zum Tausch angeboten" : "Dienst zur Übernahme angeboten", "Tausch", id),
    ]);
    return { id };
  },
  async antragInteresse(ctx, d) {
    const pid = eigenePerson(ctx);
    const id = text(d.id, "das Angebot", 60);
    const a = await eins(ctx.db, "SELECT * FROM np_antraege WHERE id = ?", id);
    if (!a || a.status !== "angeboten" || a.anbieter_id === pid) throw new Fehler(409, "Dieses Angebot ist nicht mehr verfügbar.");
    const f = await funktionen(ctx.db);
    if (!f[a.art]) throw new Fehler(403, "Diese Funktion ist ausgeschaltet.");
    const ich = await eins(ctx.db, "SELECT typ FROM np_personen WHERE id = ?", pid);
    const anb = await eins(ctx.db, "SELECT typ FROM np_personen WHERE id = ?", a.anbieter_id);
    const gruppe = (t: string) => (t === "arzt" ? "arzt" : "pflege");
    if (!ich || !anb || gruppe(ich.typ) !== gruppe(anb.typ)) throw new Fehler(403, "Dieses Angebot ist für Sie nicht sichtbar.");
    let einsatz_b: string | null = null;
    let version_b: number | null = null;
    if (a.art === "tausch") {
      einsatz_b = text(d.einsatz_b, "Ihren Gegendienst", 60);
      if (einsatz_b === a.einsatz_a) throw new Fehler(400, "Gegendienst darf nicht derselbe Dienst sein.");
      const v = await letzteVersion(ctx.db);
      const e = await eins(ctx.db, "SELECT * FROM np_einsaetze WHERE id = ? AND person_id = ?", einsatz_b, pid);
      if (!e || !v?.daten.einsaetze.some((x) => x.id === einsatz_b && x.person_id === pid)) {
        throw new Fehler(403, "Als Gegendienst nur eigene veröffentlichte Dienste wählen.");
      }
      if (e.datum < berlin(jetzt()).datum) throw new Fehler(400, "Vergangene Dienste können nicht als Gegendienst gewählt werden.");
      const schon = await eins(ctx.db, "SELECT id FROM np_antraege WHERE (einsatz_a = ? OR einsatz_b = ?) AND status IN ('angeboten','beantragt','zur_freigabe')", einsatz_b, einsatz_b);
      if (schon) throw new Fehler(409, "Für diesen Gegendienst läuft bereits ein anderer Vorgang.");
      version_b = Number(e.version);
    }
    const t = jetzt();
    const r = await ctx.db.batch([
      sql(ctx.db, "UPDATE np_antraege SET interessent_id=?, einsatz_b=?, version_b=?, zust_interessent=1, zust_anbieter=0, status='beantragt', geaendert=? WHERE id=? AND status='angeboten'", pid, einsatz_b, version_b, t, id),
      einfuegen(ctx.db, "np_meldungen", { id: neueId("me"), person_id: a.anbieter_id, ereignis: `antrag-${id}-interesse-${t}`, text: "Jemand möchte Ihr Angebot annehmen. Bitte zustimmen oder ablehnen.", gelesen: 0, zeit: t }, true),
      protokoll(ctx.db, kName(ctx), "Interesse an Angebot", "Tausch", id),
    ]);
    if (!r[0]?.meta?.changes) throw new Fehler(409, "Dieses Angebot ist nicht mehr verfügbar.");
    return { ok: true };
  },
  async antragAntworten(ctx, d) {
    const pid = eigenePerson(ctx);
    const id = text(d.id, "den Antrag", 60);
    const t = jetzt();
    const a = await eins(ctx.db, "SELECT * FROM np_antraege WHERE id = ? AND anbieter_id = ? AND status = 'beantragt'", id, pid);
    if (!a) throw new Fehler(409, "Dieser Antrag wartet nicht auf Ihre Zustimmung.");
    if (d.zustimmen) {
      await ctx.db.batch([
        sql(ctx.db, "UPDATE np_antraege SET zust_anbieter=1, status='zur_freigabe', geaendert=? WHERE id=?", t, id),
        einfuegen(ctx.db, "np_meldungen", { id: neueId("me"), person_id: a.interessent_id, ereignis: `antrag-${id}-zust-${t}`, text: "Die andere Person hat zugestimmt. Der Antrag liegt jetzt bei der Disposition.", gelesen: 0, zeit: t }, true),
        protokoll(ctx.db, kName(ctx), "Antrag zugestimmt", "Tausch", id),
      ]);
    } else {
      await ctx.db.batch([
        sql(ctx.db, "UPDATE np_antraege SET interessent_id=NULL, einsatz_b=NULL, version_b=NULL, zust_interessent=0, status='angeboten', geaendert=? WHERE id=?", t, id),
        einfuegen(ctx.db, "np_meldungen", { id: neueId("me"), person_id: a.interessent_id, ereignis: `antrag-${id}-abl-${t}`, text: "Die andere Person hat Ihr Interesse abgelehnt. Der Plan bleibt unverändert.", gelesen: 0, zeit: t }, true),
        protokoll(ctx.db, kName(ctx), "Interesse abgelehnt", "Tausch", id),
      ]);
    }
    return { ok: true };
  },
  async antragZurueckziehen(ctx, d) {
    const pid = eigenePerson(ctx);
    const id = text(d.id, "den Antrag", 60);
    const t = jetzt();
    const a = await eins(ctx.db, "SELECT * FROM np_antraege WHERE id = ?", id);
    if (!a || !["angeboten", "beantragt", "zur_freigabe"].includes(a.status)) throw new Fehler(409, "Dieser Antrag kann nicht mehr zurückgezogen werden.");
    if (a.anbieter_id === pid || (a.art === "boerse" && a.interessent_id === pid)) {
      await sql(ctx.db, "UPDATE np_antraege SET status='zurueckgezogen', geaendert=? WHERE id=?", t, id).run();
    } else if (a.interessent_id === pid) {
      await sql(ctx.db, "UPDATE np_antraege SET interessent_id=NULL, einsatz_b=NULL, version_b=NULL, zust_interessent=0, zust_anbieter=1, status='angeboten', geaendert=? WHERE id=?", t, id).run();
    } else throw new Fehler(403, "Nur eigene Anträge können zurückgezogen werden.");
    await protokoll(ctx.db, kName(ctx), "Antrag zurückgezogen", "Tausch", id).run();
    return { ok: true };
  },

  // ----- Zeiterfassung -----
  async stempeln(ctx, d) {
    const pid = eigenePerson(ctx);
    const art = auswahl(d.art, "Stempelart", ["ein", "pause_start", "pause_ende", "aus"] as const);
    const anfrage = text(d.anfrage_id, "die Anfragekennung", 80);
    const erlaubt: Record<string, string[]> = {
      ein: ["aus"],
      pause_start: ["ein", "pause_ende"],
      pause_ende: ["pause_start"],
      aus: ["ein", "pause_ende"],
    };
    const zeit = jetzt();
    const grenze = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
    const liste = erlaubt[art];
    const r = await sql(
      ctx.db,
      `INSERT OR IGNORE INTO np_stempel (id, person_id, art, zeit, tag, anfrage_id) SELECT ?, ?, ?, ?, ?, ? WHERE COALESCE((SELECT art FROM np_stempel WHERE person_id = ? AND zeit > ? ORDER BY zeit DESC LIMIT 1), 'aus') IN (${liste.map(() => "?").join(",")})`,
      neueId("sp"), pid, art, zeit, berlin(zeit).datum, anfrage, pid, grenze, ...liste,
    ).run();
    if (r.meta.changes) return { erfasst: true, zeit };
    const vorhanden = await eins(ctx.db, "SELECT * FROM np_stempel WHERE anfrage_id = ? AND person_id = ?", anfrage, pid);
    if (vorhanden) return { erfasst: true, zeit: vorhanden.zeit, wiederholt: true };
    const letzte = await eins(ctx.db, "SELECT art FROM np_stempel WHERE person_id = ? AND zeit > ? ORDER BY zeit DESC LIMIT 1", pid, grenze);
    const zustand = letzte?.art ?? "aus";
    const texte: Record<string, string> = {
      ein: "Sie sind bereits eingestempelt.",
      pause_start: zustand === "pause_start" ? "Die Pause läuft bereits." : "Sie sind nicht eingestempelt. Eine Pause ist nicht möglich.",
      pause_ende: "Es läuft keine Pause.",
      aus: zustand === "pause_start" ? "Bitte zuerst die Pause beenden." : "Sie sind nicht eingestempelt. Ausstempeln ist nicht möglich.",
    };
    throw new Fehler(409, texte[art]);
  },
  async meineZeiten(ctx) {
    const pid = eigenePerson(ctx);
    const v = await letzteVersion(ctx.db);
    const [sp, kr] = await ctx.db.batch<Row>([
      sql(ctx.db, "SELECT id, person_id, art, zeit FROM np_stempel WHERE person_id = ? ORDER BY zeit", pid),
      sql(ctx.db, "SELECT * FROM np_korrekturen WHERE person_id = ? ORDER BY erstellt DESC", pid),
    ]);
    return {
      ereignisse: sp.results ?? [],
      korrekturen: kr.results ?? [],
      geplant: (v?.daten.einsaetze ?? []).filter((e) => e.person_id === pid),
    };
  },
  async korrekturBeantragen(ctx, d) {
    const pid = eigenePerson(ctx);
    const start = uhr(d.start, "den Beginn");
    const ende = optUhr(d.ende, "das Ende");
    const folgetag = !!d.folgetag;
    if (ende) {
      if (!folgetag && minuten(ende) <= minuten(start)) {
        throw new Fehler(400, "Bei gleichem Tag muss das Ende nach dem Beginn liegen. Für Nachtarbeit über Mitternacht bitte „Endet am Folgetag“ ankreuzen.");
      }
      if (folgetag && (minuten(ende) > minuten(start) || 1440 - minuten(start) + minuten(ende) > 20 * 60)) {
        throw new Fehler(400, "Ein Nachtdienst über Mitternacht muss am Folgetag vor der Startuhrzeit enden und darf höchstens 20 Stunden dauern.");
      }
    }
    const id = neueId("kr");
    await ctx.db.batch([
      einfuegen(ctx.db, "np_korrekturen", {
        id, art: "korrektur", person_id: pid, datum: datum(d.datum), start, ende, pause_min: d.pause_min === "" || d.pause_min === null || d.pause_min === undefined ? null : ganzzahl(d.pause_min, "Pause", 0, 600),
        grund: text(d.grund, "einen Grund", 300), status: "beantragt", entscheider_name: null, entscheidung: "", version: 0, erstellt: jetzt(),
      }),
      protokoll(ctx.db, kName(ctx), "Zeitkorrektur beantragt", "Zeit", id),
    ]);
    return { id };
  },
  async zeitenUebersicht(ctx) {
    brauche(ctx, "zeit");
    const v = await letzteVersion(ctx.db);
    const [sp, kr, pe] = await ctx.db.batch<Row>([
      sql(ctx.db, "SELECT id, person_id, art, zeit FROM np_stempel ORDER BY zeit"),
      sql(ctx.db, "SELECT * FROM np_korrekturen ORDER BY erstellt DESC"),
      sql(ctx.db, "SELECT * FROM np_personen ORDER BY name"),
    ]);
    return {
      ereignisse: sp.results ?? [],
      korrekturen: kr.results ?? [],
      personen: (pe.results ?? []).map(mapPerson),
      geplant: v?.daten.einsaetze ?? [],
      eigenePerson: n(ctx.konto?.person_id),
    };
  },
  async zeitEntscheiden(ctx, d) {
    brauche(ctx, "zeit");
    const t = jetzt();
    if (d.art === "freigabe") {
      const person_id = text(d.person_id, "die Person", 40);
      if (person_id === ctx.konto?.person_id) throw new Fehler(403, "Eigene Zeiten dürfen nicht selbst freigegeben werden.");
      const tag = datum(d.datum);
      const start = uhr(d.start, "den Beginn");
      const ende = uhr(d.ende, "das Ende");
      const folgetag = !!d.folgetag;
      if (!folgetag && minuten(ende) <= minuten(start)) {
        throw new Fehler(400, "Das Ende liegt nicht nach dem Beginn. Für Nachtarbeit bitte „folgetag“ übergeben.");
      }
      if (folgetag && (minuten(ende) > minuten(start) || 1440 - minuten(start) + minuten(ende) > 20 * 60)) {
        throw new Fehler(400, "Ungültige Nachtschicht-Dauer.");
      }
      const max = await eins(ctx.db, "SELECT MAX(version) AS v FROM np_korrekturen WHERE person_id = ? AND datum = ? AND status = 'genehmigt'", person_id, tag);
      const id = neueId("kr");
      await ctx.db.batch([
        einfuegen(ctx.db, "np_korrekturen", {
          id, art: "freigabe", person_id, datum: tag, start, ende, pause_min: ganzzahl(d.pause_min ?? 0, "Pause", 0, 600), grund: "Rohzeiten geprüft und freigegeben",
          status: "genehmigt", entscheider_name: kName(ctx), entscheidung: optText(d.entscheidung, "Bemerkung", 300) ?? "", version: Number(max?.v ?? 0) + 1, erstellt: t,
        }),
        protokoll(ctx.db, kName(ctx), "Arbeitszeit freigegeben", "Zeit", id, tag),
      ]);
      return { id };
    }
    const id = text(d.id, "den Antrag", 60);
    const k = await eins(ctx.db, "SELECT * FROM np_korrekturen WHERE id = ?", id);
    if (!k || k.status !== "beantragt") throw new Fehler(409, "Dieser Antrag ist nicht mehr offen.");
    if (k.person_id === ctx.konto?.person_id) throw new Fehler(403, "Eigene Korrekturen dürfen nicht selbst freigegeben werden.");
    const max = await eins(ctx.db, "SELECT MAX(version) AS v FROM np_korrekturen WHERE person_id = ? AND datum = ? AND status = 'genehmigt'", k.person_id, k.datum);
    const status = d.genehmigen ? "genehmigt" : "abgelehnt";
    await ctx.db.batch([
      sql(ctx.db, "UPDATE np_korrekturen SET status=?, entscheider_name=?, entscheidung=?, version=? WHERE id=? AND status='beantragt'", status, kName(ctx), optText(d.entscheidung, "Bemerkung", 300) ?? "", status === "genehmigt" ? Number(max?.v ?? 0) + 1 : 0, id),
      einfuegen(ctx.db, "np_meldungen", { id: neueId("me"), person_id: k.person_id, ereignis: `korrektur-${id}`, text: `Ihre Zeitkorrektur für ${datumLang(k.datum)} wurde ${status}.`, gelesen: 0, zeit: t }, true),
      protokoll(ctx.db, kName(ctx), `Zeitkorrektur ${status}`, "Zeit", id),
    ]);
    return { status };
  },

  // ----- Administration -----
  async konten(ctx) {
    brauche(ctx, "admin");
    const rows = await alle(ctx.db, "SELECT id, login, name, rollen, bereich, person_id, beschreibung, aktiv, pw_hash IS NOT NULL AS hat_passwort FROM np_konten ORDER BY person_id IS NOT NULL, name");
    return {
      konten: rows.map((r) => ({ ...kontoInfo(r), beschreibung: r.beschreibung, aktiv: b(r.aktiv), hat_passwort: b(r.hat_passwort) })),
      demoModus: (await metaLesen(ctx.db, "demo_modus")) === "1",
      funktionen: await funktionen(ctx.db),
      personen: (await alle(ctx.db, "SELECT id, name FROM np_personen ORDER BY name")).map((p) => ({ id: p.id, name: p.name })),
    };
  },
  async kontoSpeichern(ctx, d) {
    brauche(ctx, "admin");
    const x = (d.konto ?? {}) as Row;
    const rollen = (Array.isArray(x.rollen) ? x.rollen : []).map((r: unknown) => auswahl(r, "Rolle", ["dispo", "freigabe", "mitarbeit", "zeit", "personal", "admin"] as const));
    if (!rollen.length) throw new Fehler(400, "Bitte mindestens eine Rolle wählen.");
    const bereich = auswahl(x.bereich ?? "alle", "Planungsbereich", ["alle", "arzt", "pflege"] as const);
    const person_id = optText(x.person_id, "Person", 40);
    if (rollen.includes("mitarbeit") && !person_id) throw new Fehler(400, "Für Mitarbeitende bitte eine Person zuordnen.");
    const aktiv = x.aktiv === false ? 0 : 1;
    if (x.id === ctx.konto?.id && (!aktiv || !rollen.includes("admin"))) throw new Fehler(400, "Das eigene Administrationskonto kann nicht deaktiviert oder herabgestuft werden.");
    const name = text(x.name, "einen Namen", 80);
    const login = text(x.login, "einen Benutzernamen", 60).toLowerCase();
    if (!/^[a-z0-9._-]{3,60}$/.test(login)) throw new Fehler(400, "Benutzername: nur Kleinbuchstaben, Ziffern, Punkt, Bindestrich.");
    if (x.id) {
      await ctx.db.batch([
        sql(ctx.db, "UPDATE np_konten SET login=?, name=?, rollen=?, bereich=?, person_id=?, aktiv=? WHERE id=?", login, name, JSON.stringify(rollen), bereich, person_id, aktiv, x.id),
        ...(aktiv ? [] : [sql(ctx.db, "DELETE FROM np_sitzungen WHERE konto_id = ?", x.id)]),
        protokoll(ctx.db, kName(ctx), aktiv ? "Konto geändert" : "Konto deaktiviert", "Konto", x.id),
      ]);
      return { id: x.id };
    }
    const id = neueId("k");
    try {
      await ctx.db.batch([
        einfuegen(ctx.db, "np_konten", { id, login, name, rollen: JSON.stringify(rollen), bereich, person_id, beschreibung: "", pw_hash: null, pw_salt: null, aktiv, erstellt: jetzt() }),
        protokoll(ctx.db, kName(ctx), "Konto angelegt", "Konto", id),
      ]);
    } catch {
      throw new Fehler(409, "Dieser Benutzername ist bereits vergeben.");
    }
    return { id };
  },
  async kontoPasswort(ctx, d) {
    brauche(ctx, "admin");
    const id = text(d.id, "das Konto", 40);
    const pw = text(d.passwort, "ein Passwort", 200);
    if (pw.length < 10) throw new Fehler(400, "Das Passwort braucht mindestens 10 Zeichen.");
    const h = await passwortHash(pw);
    await ctx.db.batch([
      sql(ctx.db, "UPDATE np_konten SET pw_hash=?, pw_salt=? WHERE id=?", h.hash, h.salt, id),
      sql(ctx.db, "DELETE FROM np_sitzungen WHERE konto_id = ?", id),
      protokoll(ctx.db, kName(ctx), "Passwort gesetzt", "Konto", id),
    ]);
    return { ok: true };
  },
  async demoModusSetzen(ctx, d) {
    brauche(ctx, "admin");
    await ctx.db.batch([metaSetzen(ctx.db, "demo_modus", d.an ? "1" : "0"), protokoll(ctx.db, kName(ctx), d.an ? "Demo-Anmeldung eingeschaltet" : "Demo-Anmeldung ausgeschaltet", "Konto", null)]);
    return { demoModus: !!d.an };
  },
  async backupExport(ctx) {
    brauche(ctx, "admin");
    const tabellen: Record<string, Row[]> = {};
    const r = await ctx.db.batch<Row>(PLANUNGS_TABELLEN.map((t) => sql(ctx.db, `SELECT * FROM ${t}`)));
    PLANUNGS_TABELLEN.forEach((t, i) => (tabellen[t] = r[i]?.results ?? []));
    await protokoll(ctx.db, kName(ctx), "Sicherung exportiert", "Betrieb", null).run();
    return { format: "napram-demo-sicherung", version: 1, zeit: jetzt(), funktionen: await funktionen(ctx.db), tabellen };
  },
  async backupImport(ctx, d) {
    brauche(ctx, "admin");
    const s = (d.sicherung ?? {}) as Row;
    if (s.format !== "napram-demo-sicherung" || s.version !== 1 || !s.tabellen || typeof s.tabellen !== "object" || Array.isArray(s.tabellen)) {
      throw new Fehler(400, "Das ist keine gültige Sicherungsdatei dieser Demo. Es wurde nichts verändert.");
    }
    const verboten = new Set(["__proto__", "constructor", "prototype"]);
    const st: D1PreparedStatement[] = [];
    for (const t of PLANUNGS_TABELLEN) st.push(sql(ctx.db, `DELETE FROM ${t}`));
    let anzahl = 0;
    for (const [t, rows] of Object.entries(s.tabellen as Record<string, unknown>)) {
      if (!(PLANUNGS_TABELLEN as readonly string[]).includes(t)) throw new Fehler(400, `Unbekannte Tabelle ${t}. Es wurde nichts verändert.`);
      if (!Array.isArray(rows)) throw new Fehler(400, `Tabelle ${t} ist beschädigt. Es wurde nichts verändert.`);
      const validRows: Row[] = [];
      for (const r of rows as Row[]) {
        if (!r || typeof r !== "object" || Array.isArray(r) || !Object.keys(r).every((k) => !verboten.has(k) && /^[a-z][a-z0-9_]{0,39}$/.test(k))) {
          throw new Fehler(400, `Tabelle ${t} enthält ungültige Felder. Es wurde nichts verändert.`);
        }
        validRows.push(r);
        anzahl++;
      }
      st.push(...vielEinfuegen(ctx.db, t, validRows));
    }
    if (s.funktionen && typeof s.funktionen === "object" && !Array.isArray(s.funktionen)) {
      const f = { ...FUNKTIONEN_STANDARD };
      for (const k of ["tausch", "uebernahme", "boerse", "lesebestaetigung"] as const) {
        if (k in (s.funktionen as Row)) f[k] = !!(s.funktionen as Row)[k];
      }
      st.push(metaSetzen(ctx.db, "funktionen", JSON.stringify(f)));
    }
    st.push(protokoll(ctx.db, kName(ctx), "Sicherung wiederhergestellt", "Betrieb", null, `${anzahl} Datensätze`));
    try {
      await batchAusfuehren(ctx.db, st);
    } catch {
      throw new Fehler(400, "Die Wiederherstellung ist fehlgeschlagen. Der letzte gültige Stand bleibt unverändert.");
    }
    return { anzahl };
  },
};

/** Einstiegspunkt für /api/rpc. */
export async function rpcAusfuehren(db: D1Database, request: Request, aktion: unknown, daten: unknown): Promise<Antwort> {
  const ctx: Ctx = { db, konto: null, request };
  try {
    if (typeof aktion !== "string" || !Object.prototype.hasOwnProperty.call(A, aktion)) {
      throw new Fehler(400, "Unbekannte Aktion.");
    }
    await sicherstellen(db);
    ctx.konto = await kontoAusAnfrage(db, request);
    const ergebnis = await A[aktion](ctx, (daten && typeof daten === "object" ? daten : {}) as Row);
    return { status: 200, body: { ok: true, daten: ergebnis }, cookie: ctx.cookie };
  } catch (e) {
    if (e instanceof Fehler) {
      return { status: e.status, body: { ok: false, fehler: e.message, details: e.details }, cookie: ctx.cookie };
    }
    console.error(e);
    return { status: 500, body: { ok: false, fehler: "Unerwarteter Fehler. Die Änderung wurde nicht gespeichert.", details: [] } };
  }
}
