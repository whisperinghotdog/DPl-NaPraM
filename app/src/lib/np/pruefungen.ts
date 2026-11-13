// Verständliche Prüfregeln. Jede Regel hat einen Modus (Sperre, Hinweis, aus), den die
// Disposition festlegt. Fachlich Unbekanntes ergibt immer "ungeklärt", nie "alles geprüft".

import {
  ROLLE_TEXT,
  TYP_TEXT,
  absolutIntervall,
  beruehrteTage,
  datumZahl,
  einsatzZeitText,
  intervall,
  minuten,
  passtAufRolle,
  pruefeOrtszeitBerlin,
  tagMinuten,
  uhrAusMinuten,
  type Antrag,
  type Bedarf,
  type Einsatz,
  type Person,
  type Planungsdaten,
} from "./typen";

export type Schwere = "sperre" | "hinweis" | "ungeklaert";

export interface Befund {
  code: string;
  schwere: Schwere;
  text: string;
  ziel_id: string;
  datum: string;
}

export interface RegelDef {
  code: string;
  titel: string;
  erklaerung: string;
  modi: string[];
  standard: string;
}

export const MODUS_TEXT: Record<string, string> = {
  sperre: "Sperre (Speichern verhindert)",
  hinweis: "Hinweis (Speichern erlaubt)",
  aus: "Aus",
  ungeklaert: "Noch nicht festgelegt",
  ja: "Ja, zählt",
  nein: "Nein, zählt nicht",
};

export const REGELN: RegelDef[] = [
  {
    code: "rolle",
    titel: "Platz passt zur Berufsgruppe",
    erklaerung: "Arztplatz nur mit Ärztin oder Arzt. Pflegeplatz mit Pflegekraft oder Studierenden (bestätigt).",
    modi: ["sperre", "hinweis", "aus"],
    standard: "sperre",
  },
  {
    code: "doppelbelegung",
    titel: "Doppelbelegung (auch über Mitternacht)",
    erklaerung: "Dieselbe Person ist zur selben Zeit zweimal eingeplant. 08:00 bis 10:00 und 10:00 bis 12:00 überschneiden sich nicht.",
    modi: ["hinweis", "sperre", "aus"],
    standard: "hinweis",
  },
  {
    code: "abwesenheit",
    titel: "Abwesenheit",
    erklaerung: "Für den Zeitraum liegt eine bestätigte Nichtverfügbarkeit vor. Der Grund wird nicht angezeigt.",
    modi: ["hinweis", "sperre", "aus"],
    standard: "hinweis",
  },
  {
    code: "verfuegbarkeit",
    titel: "Als nicht verfügbar gemeldet",
    erklaerung: "Die Person hat für diese Zeit „nicht verfügbar“ gemeldet.",
    modi: ["hinweis", "aus"],
    standard: "hinweis",
  },
  {
    code: "wunsch",
    titel: "Wunsch",
    erklaerung: "Der Einsatz widerspricht einem Wunsch. Ein Wunsch ist nie ein Verbot.",
    modi: ["hinweis", "aus"],
    standard: "hinweis",
  },
  {
    code: "qualifikation",
    titel: "Qualifikation",
    erklaerung: "Der Bedarf verlangt eine Qualifikation. Fehlend, abgelaufen und unbekannt werden unterschieden.",
    modi: ["hinweis", "sperre", "aus"],
    standard: "hinweis",
  },
  {
    code: "unterbesetzung",
    titel: "Unterbesetzung über die Zeit",
    erklaerung: "Zeigt, wann und wie lange eine geeignete Person fehlt, nicht nur die Zahl der Namen.",
    modi: ["hinweis", "aus"],
    standard: "hinweis",
  },
  {
    code: "ortswechsel",
    titel: "Standortwechsel am selben Tag",
    erklaerung: "Die Wegezeit ist nicht festgelegt. Ein Wechsel wird deshalb als ungeklärt gezeigt.",
    modi: ["hinweis", "aus"],
    standard: "hinweis",
  },
  {
    code: "studierende_haus",
    titel: "Studierende nicht allein im Haus",
    erklaerung: "Während des Einsatzes muss mindestens ein Arzt oder eine Pflegekraft im selben Haus sein, nicht zwingend im selben Raum (bestätigt).",
    modi: ["hinweis", "sperre", "aus"],
    standard: "hinweis",
  },
  {
    code: "studierende_awr",
    titel: "Studierende nicht allein im Aufwachraum",
    erklaerung: "Studierende dürfen nicht allein für den Aufwachraum eingeplant werden (bestätigt). Welche Begleitung nötig ist, ist offen.",
    modi: ["hinweis", "sperre", "aus"],
    standard: "hinweis",
  },
  {
    code: "einarbeitung",
    titel: "Einarbeitung zählt als Besetzung",
    erklaerung: "Ob eine Person in Einarbeitung einen Platz voll besetzt, ist fachlich noch offen.",
    modi: ["ungeklaert", "ja", "nein"],
    standard: "ungeklaert",
  },
];

/** Regeln, für die bewusst keine Zahlen hinterlegt sind (keine erfundenen Grenzwerte). */
export const NICHT_FESTGELEGT = [
  "Ruhezeiten zwischen zwei Diensten",
  "Höchstarbeitszeit pro Tag und Woche",
  "Pausenregeln",
  "Wegezeiten zwischen Standorten",
  "Melde- und Vorlauffristen",
  "Sperre oder Warnung: wer darf begründet abweichen",
];

export function modus(d: Pick<Planungsdaten, "regeln">, code: string): string {
  return d.regeln.find((r) => r.code === code)?.modus ?? REGELN.find((r) => r.code === code)?.standard ?? "hinweis";
}

function befund(
  d: Pick<Planungsdaten, "regeln">,
  code: string,
  text: string,
  ziel_id: string,
  datum: string,
  feste?: Schwere,
): Befund | null {
  const m = modus(d, code);
  if (m === "aus") return null;
  const schwere: Schwere = feste ?? (m === "sperre" ? "sperre" : "hinweis");
  return { code, schwere, text, ziel_id, datum };
}

function ortText(d: Planungsdaten, e: { standort_id: string; saal_id: string | null }): string {
  const st = d.standorte.find((s) => s.id === e.standort_id)?.name ?? "Standort";
  const sa = e.saal_id ? d.saele.find((s) => s.id === e.saal_id)?.name : null;
  return sa ? `${st}, ${sa}` : st;
}

/** Abdeckung der Zeitspanne [von, bis) durch eine Liste von Intervallen. */
function deckt(intervalle: { von: number; bis: number }[], von: number, bis: number): boolean {
  const sortiert = [...intervalle].sort((a, b) => a.von - b.von);
  let stand = von;
  for (const iv of sortiert) {
    if (iv.von > stand) break;
    if (iv.bis > stand) stand = iv.bis;
    if (stand >= bis) return true;
  }
  return stand >= bis;
}

/** Zeitfenster eines Einsatzes an einem konkreten Standort (berücksichtigt geteilte Dienste/Abschnitte). */
function anwesenheitAmStandort(
  o: Einsatz,
  standortId: string,
): { saal_id: string | null; taetigkeit: Einsatz["taetigkeit"]; von: number; bis: number | null; text: string }[] {
  if (o.abschnitte.length > 0) {
    return o.abschnitte
      .filter((a) => a.standort_id === standortId)
      .map((a) => ({
        saal_id: a.saal_id,
        taetigkeit: a.taetigkeit,
        von: minuten(a.start),
        bis: a.ende ? minuten(a.ende) : null,
        text: `${a.start} bis ${a.ende ?? "offen"}`,
      }));
  }
  if (o.standort_id !== standortId) return [];
  const iv = intervall(o);
  return [{ saal_id: o.saal_id, taetigkeit: o.taetigkeit, von: iv.von, bis: iv.bis, text: einsatzZeitText(o) }];
}

export interface Hausregel {
  status: "erfuellt" | "nicht_bestaetigt" | "nicht_pruefbar";
  kollegen: { person: Person; ort: string; zeit: string; andererRaum: boolean; deckt: boolean }[];
  beispiel: { person: Person; ort: string; zeit: string; andererRaum: boolean } | null;
}

/** Hausweite Anwesenheitsregel für Studierende (bestätigt, abschnittsgenau). */
export function hausregel(d: Planungsdaten, e: Einsatz): Hausregel | null {
  const p = d.personen.find((x) => x.id === e.person_id);
  if (!p || p.typ !== "studierend") return null;
  const eigen = intervall(e);
  const kollegen: Hausregel["kollegen"] = [];
  const bekannte: { von: number; bis: number }[] = [];
  for (const o of d.einsaetze) {
    if (o.id === e.id || o.datum !== e.datum) continue;
    const k = d.personen.find((x) => x.id === o.person_id);
    if (!k || (k.typ !== "arzt" && k.typ !== "pflege")) continue;
    for (const seg of anwesenheitAmStandort(o, e.standort_id)) {
      const ueber = seg.von < (eigen.bis ?? 99999) && eigen.von < (seg.bis ?? 99999);
      if (!ueber) continue;
      const deckt1 = eigen.bis !== null && seg.bis !== null && seg.von <= eigen.von && seg.bis >= eigen.bis;
      kollegen.push({
        person: k,
        ort: ortText(d, { standort_id: e.standort_id, saal_id: seg.saal_id }),
        zeit: seg.text,
        andererRaum: seg.saal_id !== e.saal_id || seg.taetigkeit !== e.taetigkeit,
        deckt: deckt1,
      });
      if (seg.bis !== null) bekannte.push({ von: seg.von, bis: seg.bis });
    }
  }
  kollegen.sort((a, b) => Number(b.deckt) - Number(a.deckt) || Number(b.andererRaum) - Number(a.andererRaum));
  const beispiel = kollegen.find((k) => k.deckt && k.andererRaum) ?? kollegen.find((k) => k.deckt) ?? null;
  if (eigen.bis === null) return { status: "nicht_pruefbar", kollegen, beispiel: null };
  const ok = deckt(bekannte, eigen.von, eigen.bis);
  return { status: ok ? "erfuellt" : "nicht_bestaetigt", kollegen, beispiel };
}

function istAwr(d: Planungsdaten, e: { taetigkeit: Einsatz["taetigkeit"]; bedarf_id?: string | null }): boolean {
  if (e.taetigkeit === "awr") return true;
  const b = e.bedarf_id ? d.bedarfe.find((x) => x.id === e.bedarf_id) : null;
  return b?.rolle === "awr";
}

/** Alle Befunde zu einem Einsatz. */
export function pruefeEinsatz(d: Planungsdaten, e: Einsatz): Befund[] {
  const out: Befund[] = [];
  const add = (b: Befund | null) => {
    if (b) out.push(b);
  };
  const p = d.personen.find((x) => x.id === e.person_id);
  const name = p?.name ?? "Die Person";
  const eigen = intervall(e);
  const eigenAbs = absolutIntervall(e);
  const tage = beruehrteTage(e);
  const b = e.bedarf_id ? d.bedarfe.find((x) => x.id === e.bedarf_id) : null;

  if (e.ende === null) {
    out.push({
      code: "offene_zeit",
      schwere: "ungeklaert",
      text:
        e.ende_art === "offen_bis_op_ende"
          ? "Das Dienstende hängt am OP-Ende. Dauer und Überschneidungen sind noch nicht vollständig prüfbar."
          : "Das Dienstende fehlt. Dauer und Überschneidungen sind noch nicht vollständig prüfbar.",
      ziel_id: e.id,
      datum: e.datum,
    });
  }
  // Zeitumstellung Europe/Berlin (mehrdeutige Winterzeit-Stunde als ungeklärt kennzeichnen)
  const startDst = pruefeOrtszeitBerlin(e.datum, e.start);
  const endeTag = e.ende_datum && e.ende_datum > e.datum ? e.ende_datum : e.datum;
  const endeDst = e.ende ? pruefeOrtszeitBerlin(endeTag, e.ende) : "normal";
  if (startDst === "mehrdeutig" || endeDst === "mehrdeutig") {
    out.push({
      code: "zeitumstellung",
      schwere: "ungeklaert",
      text: "Die angegebene Uhrzeit kommt wegen der Zeitumstellung (Winterzeit) doppelt vor. Dauer und Reihenfolge sind ungeklärt.",
      ziel_id: e.id,
      datum: e.datum,
    });
  }

  if (p && !p.aktiv) {
    out.push({ code: "inaktiv", schwere: "hinweis", text: `${name} ist deaktiviert.`, ziel_id: e.id, datum: e.datum });
  }
  if (b && p && !passtAufRolle(p.typ, b.rolle)) {
    add(befund(d, "rolle", `${name} (${TYP_TEXT[p.typ]}) passt nicht auf den ${ROLLE_TEXT[b.rolle]}.`, e.id, e.datum));
  }

  for (const o of d.einsaetze) {
    if (o.id === e.id || o.person_id !== e.person_id) continue;
    const oAbs = absolutIntervall(o);
    if (Math.abs(oAbs.von - eigenAbs.von) > 2880) continue;
    const ueber = eigenAbs.von < oAbs.bisOffenGrenze && oAbs.von < eigenAbs.bisOffenGrenze;
    if (ueber) {
      const sicher = eigenAbs.bis !== null && oAbs.bis !== null;
      const amTag = o.datum !== e.datum ? ` am ${datumZahl(o.datum)}` : "";
      const text = `${name} ist${amTag} von ${einsatzZeitText(o)} bereits anders eingeplant (${ortText(d, o)}).`;
      add(
        befund(
          d,
          "doppelbelegung",
          sicher ? text : `${text} Wegen eines offenen Dienstendes ist das noch ungeklärt.`,
          e.id,
          e.datum,
          sicher ? undefined : "ungeklaert",
        ),
      );
    } else if (o.datum === e.datum && o.standort_id !== e.standort_id) {
      add(
        befund(
          d,
          "ortswechsel",
          `Am selben Tag auch in ${ortText(d, o)} (${einsatzZeitText(o)}). Die Wegezeit ist noch ungeklärt.`,
          e.id,
          e.datum,
          "ungeklaert",
        ),
      );
    }
  }
  const orte = new Set([e.standort_id, ...e.abschnitte.map((a) => a.standort_id)]);
  if (orte.size > 1) {
    add(
      befund(
        d,
        "ortswechsel",
        "Dieser Dienst hat Abschnitte an verschiedenen Standorten. Die Wegezeit ist noch ungeklärt.",
        e.id,
        e.datum,
        "ungeklaert",
      ),
    );
  }

  for (const a of d.abwesenheiten) {
    if (a.person_id !== e.person_id || a.status === "abgelehnt") continue;
    if (!tage.some((tag) => a.von <= tag && a.bis >= tag)) continue;
    if (a.status === "bestaetigt") {
      add(befund(d, "abwesenheit", "Für diesen Zeitraum liegt eine bestätigte Nichtverfügbarkeit vor.", e.id, e.datum));
    } else {
      add(
        befund(d, "abwesenheit", "Für diesen Zeitraum ist eine Abwesenheit beantragt, aber noch nicht entschieden.", e.id, e.datum, "ungeklaert"),
      );
    }
  }
  for (const v of d.verfuegbarkeiten) {
    if (v.person_id !== e.person_id || v.datum !== e.datum || v.art !== "nicht_verfuegbar") continue;
    const iv = { von: v.start ? minuten(v.start) : 0, bis: v.ende ? minuten(v.ende) : 1440 };
    const ueber = eigen.von < iv.bis && iv.von < (eigen.bis ?? 1440);
    if (ueber) {
      add(
        befund(
          d,
          "verfuegbarkeit",
          `${name} hat ${v.start ? `von ${v.start} bis ${v.ende ?? "Tagesende"}` : "für diesen Tag"} „nicht verfügbar“ gemeldet.`,
          e.id,
          e.datum,
        ),
      );
    }
  }
  for (const w of d.wuensche) {
    if (w.person_id !== e.person_id || !tage.includes(w.datum) || w.typ !== "frei") continue;
    if (w.status === "offen" || w.status === "genehmigt") {
      add(
        befund(
          d,
          "wunsch",
          w.status === "genehmigt"
            ? "Dieser Einsatz widerspricht einem genehmigten Wunsch auf frei."
            : "Dieser Einsatz widerspricht dem hinterlegten Wunsch auf frei.",
          e.id,
          e.datum,
        ),
      );
    }
  }
  if (b?.quali && p) {
    const q = p.quali.find((x) => x.code === b.quali);
    if (!q || q.status === "unbekannt") {
      add(
        befund(d, "qualifikation", `Für diesen Bedarf ist „${b.quali}“ nötig. Für ${name} ist das nicht bestätigt.`, e.id, e.datum, "ungeklaert"),
      );
    } else if (q.status === "abgelaufen" || (q.bis && q.bis < e.datum)) {
      add(befund(d, "qualifikation", `„${b.quali}“ ist für ${name} abgelaufen.`, e.id, e.datum));
    }
  }
  if (e.status === "pruefen") {
    out.push({
      code: "pruefen",
      schwere: "hinweis",
      text: e.pruefen_grund || "Dieser Einsatz ist zur Prüfung markiert.",
      ziel_id: e.id,
      datum: e.datum,
    });
  }
  if (e.status === "ungeklaert") {
    out.push({
      code: "teilnahme",
      schwere: "ungeklaert",
      text: "Teilnahme oder Einsatz ist noch nicht bestätigt.",
      ziel_id: e.id,
      datum: e.datum,
    });
  }
  if (e.einarbeitung) {
    const m = modus(d, "einarbeitung");
    out.push({
      code: "einarbeitung",
      schwere: m === "ungeklaert" ? "ungeklaert" : "hinweis",
      text:
        m === "ja"
          ? "Einarbeitung: zählt laut festgelegter Regel als Besetzung."
          : m === "nein"
            ? "Einarbeitung: zählt laut festgelegter Regel nicht als Besetzung."
            : "Einarbeitung: Ob sie als volle Besetzung zählt, ist nicht festgelegt. Sie wird deshalb nicht mitgezählt.",
      ziel_id: e.id,
      datum: e.datum,
    });
  }
  if (p?.typ === "studierend") {
    const h = hausregel(d, e);
    if (h?.status === "nicht_bestaetigt") {
      add(
        befund(
          d,
          "studierende_haus",
          `Während ${einsatzZeitText(e)} ist nicht durchgehend ein Arzt oder eine Pflegekraft im selben Haus eingeplant.`,
          e.id,
          e.datum,
        ),
      );
    } else if (h?.status === "nicht_pruefbar") {
      add(
        befund(d, "studierende_haus", "Hausregel für Studierende nicht prüfbar, weil das Dienstende offen ist.", e.id, e.datum, "ungeklaert"),
      );
    }
    if (istAwr(d, e)) {
      const andere: { von: number; bis: number }[] = [];
      let offen = false;
      for (const o of d.einsaetze) {
        if (o.id === e.id || o.datum !== e.datum) continue;
        const k = d.personen.find((x) => x.id === o.person_id);
        if (!k || k.typ === "studierend") continue;
        for (const seg of anwesenheitAmStandort(o, e.standort_id)) {
          const imAwr = seg.taetigkeit === "awr" || (!o.abschnitte.length && istAwr(d, o));
          if (!imAwr) continue;
          if (seg.bis === null) offen = true;
          else andere.push({ von: seg.von, bis: seg.bis });
        }
      }
      const ok = eigen.bis !== null && deckt(andere, eigen.von, eigen.bis);
      if (!ok) {
        add(
          befund(
            d,
            "studierende_awr",
            offen
              ? "Studierende im Aufwachraum: Ob durchgehend jemand dabei ist, ist wegen eines offenen Endes ungeklärt."
              : "Studierende dürfen nicht allein für den Aufwachraum eingeplant werden. Im Aufwachraum ist nicht durchgehend jemand anderes eingeplant.",
            e.id,
            e.datum,
            offen ? "ungeklaert" : undefined,
          ),
        );
      } else {
        out.push({
          code: "awr_begleitung",
          schwere: "ungeklaert",
          text: "Im Aufwachraum ist jemand dabei. Welche Begleitung genau nötig ist, ist noch offen.",
          ziel_id: e.id,
          datum: e.datum,
        });
      }
    }
  }
  return out;
}

export interface Segment {
  von: number;
  bis: number;
  status: "ok" | "ungeklaert" | "luecke";
  fehlend: number;
}

export interface Abdeckung {
  zugeordnet: Einsatz[];
  zaehlend: Einsatz[];
  /** Komplett freie Plätze ohne jede zählende Zuordnung. */
  offenePlaetze: number;
  /** Höchste fehlende Personenanzahl in einem Zeitabschnitt (zählt auch Teilzeit-Lücken wie D07). */
  unbesetzt: number;
  /** Nur true, wenn über das gesamte Zeitfenster sicher und bestätigt besetzt ist. */
  vollBesetzt: boolean;
  segmente: Segment[];
  befunde: Befund[];
  fensterOffen: boolean;
}

/** Abdeckung eines Bedarfs über die Zeit (Bedarf ist keine Zuweisung; zwei Namen heißen nicht automatisch voll besetzt). */
export function abdeckung(d: Planungsdaten, b: Bedarf): Abdeckung {
  const prog = b.programm_id ? d.programme.find((p) => p.id === b.programm_id) : null;
  const zaehltEinarbeitung = modus(d, "einarbeitung") === "ja";
  const zugeordnet = d.einsaetze.filter((e) => e.bedarf_id === b.id);
  const befunde: Befund[] = [];

  type Iv = { person: string; von: number; bis: number | null; sicher: boolean };
  const ivs: Iv[] = [];
  const zaehlend: Einsatz[] = [];
  for (const e of zugeordnet) {
    if (e.einarbeitung && !zaehltEinarbeitung) continue;
    const p = d.personen.find((x) => x.id === e.person_id);
    if (!p || !passtAufRolle(p.typ, b.rolle)) continue;
    let sicher = e.status !== "ungeklaert";
    if (b.quali) {
      const q = p.quali.find((x) => x.code === b.quali);
      if (!q || q.status !== "bestaetigt" || (q.bis && q.bis < b.datum)) sicher = false;
    }
    const passende = e.abschnitte.filter(
      (a) => (b.saal_id ? a.saal_id === b.saal_id : a.standort_id === b.standort_id),
    );
    const quellen = e.abschnitte.length ? passende.map((a) => ({ ...a, datum: e.datum, ende_datum: null })) : [e];
    if (!quellen.length) continue;
    zaehlend.push(e);
    for (const q of quellen) {
      const iv = intervall(q);
      ivs.push({ person: e.person_id, von: iv.von, bis: iv.bis, sicher });
    }
  }
  const personen = new Set(zaehlend.map((e) => e.person_id));
  const offenePlaetze = Math.max(0, b.anzahl - personen.size);

  if (prog?.status === "abgesagt") {
    befunde.push({
      code: "programm_abgesagt",
      schwere: "hinweis",
      text: `Das OP-Programm ist abgesagt${prog.absage_grund ? ` (${prog.absage_grund})` : ""}. Zugeordnete Einsätze müssen geprüft werden.`,
      ziel_id: b.id,
      datum: b.datum,
    });
    return { zugeordnet, zaehlend, offenePlaetze: 0, unbesetzt: 0, vollBesetzt: false, segmente: [], befunde, fensterOffen: false };
  }
  if (prog?.status === "ungeklaert") {
    befunde.push({
      code: "programm_ungeklaert",
      schwere: "ungeklaert",
      text: "Der Programmstatus ist ungeklärt.",
      ziel_id: b.id,
      datum: b.datum,
    });
  }
  if (modus(d, "unterbesetzung") === "aus") {
    return { zugeordnet, zaehlend, offenePlaetze, unbesetzt: offenePlaetze, vollBesetzt: offenePlaetze === 0 && b.ende !== null, segmente: [], befunde, fensterOffen: b.ende === null };
  }

  const von = minuten(b.start);
  const endeText = b.ende;
  if (endeText === null) {
    const amStart = new Set(ivs.filter((i) => i.von <= von && (i.bis === null || i.bis > von)).map((i) => i.person));
    const fehlendStart = Math.max(0, b.anzahl - amStart.size);
    if (fehlendStart > 0) {
      befunde.push({
        code: "unterbesetzung",
        schwere: "hinweis",
        text: `Ab ${b.start} fehlt ${fehlendStart === 1 ? "eine geeignete Person" : `${fehlendStart} geeignete Personen`}.`,
        ziel_id: b.id,
        datum: b.datum,
      });
    }
    befunde.push({
      code: "bedarf_ende_offen",
      schwere: "ungeklaert",
      text: "Das Ende des Bedarfs ist offen. Ob bis zum Ende besetzt ist, lässt sich nicht prüfen.",
      ziel_id: b.id,
      datum: b.datum,
    });
    return { zugeordnet, zaehlend, offenePlaetze, unbesetzt: Math.max(offenePlaetze, fehlendStart), vollBesetzt: false, segmente: [], befunde, fensterOffen: true };
  }

  const bis = minuten(endeText);
  const punkte = new Set<number>([von, bis]);
  for (const i of ivs) {
    if (i.von > von && i.von < bis) punkte.add(i.von);
    if (i.bis !== null && i.bis > von && i.bis < bis) punkte.add(i.bis);
  }
  const sortiert = [...punkte].sort((a, b2) => a - b2);
  const roh: Segment[] = [];
  for (let k = 0; k < sortiert.length - 1; k++) {
    const a = sortiert[k];
    const z = sortiert[k + 1];
    const sicher = new Set(ivs.filter((i) => i.sicher && i.von <= a && i.bis !== null && i.bis >= z).map((i) => i.person));
    const moeglich = new Set(ivs.filter((i) => i.von <= a && (i.bis === null || i.bis >= z)).map((i) => i.person));
    const status: Segment["status"] =
      sicher.size >= b.anzahl ? "ok" : moeglich.size >= b.anzahl ? "ungeklaert" : "luecke";
    roh.push({ von: a, bis: z, status, fehlend: Math.max(0, b.anzahl - moeglich.size) });
  }
  const segmente: Segment[] = [];
  for (const s of roh) {
    const letzt = segmente[segmente.length - 1];
    if (letzt && letzt.status === s.status && letzt.fehlend === s.fehlend && letzt.bis === s.von) letzt.bis = s.bis;
    else segmente.push({ ...s });
  }
  let maxLuecke = 0;
  for (const s of segmente) {
    if (s.status === "luecke") {
      if (s.fehlend > maxLuecke) maxLuecke = s.fehlend;
      const ganz = s.von === von && s.bis === bis;
      const n = s.fehlend;
      befunde.push({
        code: "unterbesetzung",
        schwere: "hinweis",
        text: ganz
          ? `Unbesetzt: ${n === 1 ? "ein Platz" : `${n} Plätze`} von ${b.start} bis ${endeText}.`
          : `Zwischen ${uhrAusMinuten(s.von)} und ${uhrAusMinuten(s.bis)} fehlt ${n === 1 ? "eine geeignete Person" : `${n} geeignete Personen`}.`,
        ziel_id: b.id,
        datum: b.datum,
      });
    } else if (s.status === "ungeklaert") {
      befunde.push({
        code: "abdeckung_ungeklaert",
        schwere: "ungeklaert",
        text: `Zwischen ${uhrAusMinuten(s.von)} und ${uhrAusMinuten(s.bis)} ist die Besetzung ungeklärt (offenes Ende, unbestätigte Qualifikation oder Teilnahme).`,
        ziel_id: b.id,
        datum: b.datum,
      });
    }
  }
  const unbesetzt = Math.max(offenePlaetze, maxLuecke);
  const vollBesetzt = unbesetzt === 0 && prog?.status !== "ungeklaert" && segmente.every((s) => s.status === "ok");
  return { zugeordnet, zaehlend, offenePlaetze, unbesetzt, vollBesetzt, segmente, befunde, fensterOffen: false };
}

export interface Tagespruefung {
  einsatz: Map<string, Befund[]>;
  bedarf: Map<string, Abdeckung>;
  alle: Befund[];
}

export function pruefeZeitraum(d: Planungsdaten, von: string, bis: string): Tagespruefung {
  const einsatz = new Map<string, Befund[]>();
  const bedarf = new Map<string, Abdeckung>();
  const alle: Befund[] = [];
  for (const e of d.einsaetze) {
    if (e.datum < von || e.datum > bis) continue;
    const b = pruefeEinsatz(d, e);
    einsatz.set(e.id, b);
    alle.push(...b);
  }
  for (const b of d.bedarfe) {
    if (b.datum < von || b.datum > bis) continue;
    const a = abdeckung(d, b);
    bedarf.set(b.id, a);
    alle.push(...a.befunde);
  }
  return { einsatz, bedarf, alle };
}

export interface Kandidat {
  person: Person;
  passt: boolean;
  gruende: string[];
  verfuegbar: boolean;
}

/** Besetzungsvorschläge mit Gründen (auch für ein Teil-Zeitfenster, z. B. Zeitlücke 12:00 bis 14:00). */
export function kandidaten(d: Planungsdaten, b: Bedarf, fensterStart?: string, fensterEnde?: string | null): Kandidat[] {
  const startUhr = fensterStart ?? b.start;
  const endeUhr = fensterEnde !== undefined ? fensterEnde : b.ende;
  const tagBasis = tagMinuten(b.datum);
  const fenster = { von: tagBasis + minuten(startUhr), bis: endeUhr ? tagBasis + minuten(endeUhr) : tagBasis + 1440 };
  const liste: Kandidat[] = [];
  for (const p of d.personen) {
    if (!p.aktiv || !passtAufRolle(p.typ, b.rolle)) continue;
    // Wer bereits genau dieses Zeitfenster auf diesem Bedarf abdeckt, nicht noch einmal vorschlagen
    const decktSchon = d.einsaetze.some((e) => {
      if (e.bedarf_id !== b.id || e.person_id !== p.id) return false;
      const iv = absolutIntervall(e);
      return iv.von <= fenster.von && iv.bisOffenGrenze >= fenster.bis;
    });
    if (decktSchon) continue;
    const gruende: string[] = [];
    let passt = true;
    let verfuegbar = false;
    for (const e of d.einsaetze) {
      if (e.person_id !== p.id) continue;
      const iv = absolutIntervall(e);
      if (Math.abs(iv.von - fenster.von) > 2880) continue;
      if (fenster.von < iv.bisOffenGrenze && iv.von < fenster.bis) {
        passt = false;
        gruende.push(`Überschneidung${e.datum !== b.datum ? ` (${datumZahl(e.datum)})` : ""}: ${einsatzZeitText(e)} in ${ortText(d, e)}`);
      } else if (e.datum === b.datum && e.standort_id !== b.standort_id) {
        gruende.push(`Am selben Tag auch in ${ortText(d, e)}, Wegezeit ungeklärt`);
      }
    }
    for (const a of d.abwesenheiten) {
      if (a.person_id !== p.id || a.von > b.datum || a.bis < b.datum) continue;
      if (a.status === "bestaetigt") {
        passt = false;
        gruende.push("Bestätigte Abwesenheit");
      } else if (a.status === "beantragt") gruende.push("Abwesenheit beantragt");
    }
    for (const v of d.verfuegbarkeiten) {
      if (v.person_id !== p.id || v.datum !== b.datum) continue;
      if (v.art === "verfuegbar") {
        const vVon = tagBasis + (v.start ? minuten(v.start) : 0);
        const vBis = tagBasis + (v.ende ? minuten(v.ende) : 1440);
        if (vVon <= fenster.von && vBis >= fenster.bis) {
          verfuegbar = true;
          gruende.push(`Verfügbar gemeldet${v.start ? ` ${v.start} bis ${v.ende ?? "offen"}` : ""}`);
        } else {
          gruende.push(`Nur Teilverfügbarkeit ${v.start ?? "00:00"} bis ${v.ende ?? "24:00"}`);
        }
      } else if (v.art === "nicht_verfuegbar") {
        const vVon = tagBasis + (v.start ? minuten(v.start) : 0);
        const vBis = tagBasis + (v.ende ? minuten(v.ende) : 1440);
        if (fenster.von < vBis && vVon < fenster.bis) {
          passt = false;
          gruende.push("Als nicht verfügbar gemeldet");
        }
      } else gruende.push("Verfügbarkeit ungeklärt");
    }
    for (const w of d.wuensche) {
      if (w.person_id === p.id && w.datum === b.datum && w.typ === "frei" && (w.status === "offen" || w.status === "genehmigt")) {
        gruende.push(w.status === "genehmigt" ? "Genehmigter Wunsch: frei" : "Wunsch: frei");
      }
    }
    if (b.quali) {
      const q = p.quali.find((x) => x.code === b.quali);
      if (!q || q.status === "unbekannt") gruende.push(`„${b.quali}“ nicht bestätigt`);
      else if (q.status === "abgelaufen" || (q.bis && q.bis < b.datum)) gruende.push(`„${b.quali}“ abgelaufen`);
      else gruende.push(`„${b.quali}“ bestätigt`);
    }
    if (p.typ === "studierend") gruende.push("Studierende: Hausregel nach dem Einplanen prüfen");
    if (!gruende.length) gruende.push("Keine bekannten Einwände. Verfügbarkeit nicht gemeldet.");
    liste.push({ person: p, passt, gruende, verfuegbar });
  }
  liste.sort((a, b2) => Number(b2.passt) - Number(a.passt) || Number(b2.verfuegbar) - Number(a.verfuegbar));
  return liste;
}

/** Vorabprüfung eines offenen Tausch-/Übernahme-/Börsenantrags für die Disposition (Stufe 6b / F20). */
export function pruefeAntragVorschau(
  plan: Planungsdaten,
  a: Antrag,
  boerseZeit?: { start: string; ende: string },
): { veraltet: boolean; grund?: string; befunde: Befund[] } {
  if (a.art === "boerse") {
    const bd = plan.bedarfe.find((x) => x.id === a.bedarf_id);
    const p = plan.personen.find((x) => x.id === a.interessent_id);
    if (!bd || !p) return { veraltet: true, grund: "Bedarf oder Person existiert nicht mehr.", befunde: [] };
    const start = boerseZeit?.start || bd.start;
    const ende = boerseZeit ? boerseZeit.ende || null : bd.ende;
    const neu: Einsatz = {
      id: "vorschau-boerse",
      person_id: p.id,
      bedarf_id: bd.id,
      datum: bd.datum,
      standort_id: bd.standort_id,
      saal_id: bd.saal_id,
      taetigkeit: bd.rolle === "awr" ? "awr" : "op",
      start,
      ende,
      ende_art: ende ? "fest" : "offen_bis_op_ende",
      ende_datum: null,
      status: "geplant",
      pruefen_grund: "",
      einarbeitung: false,
      betreuer_id: null,
      abschnitte: [],
      notiz: "",
      version: 1,
      quelle: "tausch",
      import_lauf: null,
      geaendert: "",
    };
    return { veraltet: false, befunde: pruefeEinsatz({ ...plan, einsaetze: [...plan.einsaetze, neu] }, neu) };
  }
  const ea = plan.einsaetze.find((x) => x.id === a.einsatz_a);
  if (!ea || ea.version !== a.version_a || ea.person_id !== a.anbieter_id) {
    return { veraltet: true, grund: "Der angebotene Dienst wurde nach Antragstellung geändert oder entfernt.", befunde: [] };
  }
  if (!a.interessent_id || !a.anbieter_id) return { veraltet: false, befunde: [] };
  const neuA: Einsatz = { ...ea, person_id: a.interessent_id };
  let neuB: Einsatz | null = null;
  if (a.art === "tausch") {
    const eb = plan.einsaetze.find((x) => x.id === a.einsatz_b);
    if (!eb || eb.version !== a.version_b || eb.person_id !== a.interessent_id) {
      return { veraltet: true, grund: "Der Gegendienst wurde nach Antragstellung geändert oder entfernt.", befunde: [] };
    }
    neuB = { ...eb, person_id: a.anbieter_id };
  }
  const probe: Planungsdaten = {
    ...plan,
    einsaetze: plan.einsaetze.map((x) => (x.id === neuA.id ? neuA : neuB && x.id === neuB.id ? neuB : x)),
  };
  return {
    veraltet: false,
    befunde: [...pruefeEinsatz(probe, neuA), ...(neuB ? pruefeEinsatz(probe, neuB) : [])],
  };
}

export const SCHWERE_TEXT: Record<Schwere, string> = {
  sperre: "Sperre",
  hinweis: "Hinweis",
  ungeklaert: "Ungeklärt",
};
