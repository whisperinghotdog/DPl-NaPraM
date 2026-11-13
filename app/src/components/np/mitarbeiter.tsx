// Mitarbeiterportal (für Smartphone geeignet): eigener veröffentlichter Plan, Hinweise, Wünsche, Tausch, Zeiterfassung, Meldungen.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ABW_STATUS_TEXT,
  ANTRAG_ART_TEXT,
  ANTRAG_STATUS_TEXT,
  PROGRAMM_STATUS_TEXT,
  ROLLE_TEXT,
  TAETIGKEIT_TEXT,
  VERF_TEXT,
  WUNSCH_STATUS_TEXT,
  WUNSCH_TYP_TEXT,
  berlin,
  datumKurz,
  datumLang,
  einsatzZeitText,
  heuteBerlin,
  zeitpunktText,
  zeitspanne,
  type Abwesenheit,
  type Antrag,
  type Anweisung,
  type Bedarf,
  type Einsatz,
  type Kommentar,
  type Person,
  type Programm,
  type Saal,
  type Standort,
  type Verfuegbarkeit,
  type Wunsch,
} from "../../lib/np/typen";
import { dauerText, schichten, STEMPEL_TEXT, zustandNach, type StempelEreignis } from "../../lib/np/zeit";
import { fehlerText, herunterladen, neueAnfrageId, rpc } from "../../lib/np/api";
import { korrekturEndeText, type Korrektur } from "./zeiten";
import { Bestaetigen, Chip, Feld, Karte, Knopf, Laden, Leer, Reiter, useToast } from "./ui";

interface MeinPlan {
  ich: Person;
  version: { nummer: number; zeit: string } | null;
  einsaetze: Einsatz[];
  programme: Programm[];
  bedarfe: Bedarf[];
  offenePlaetze: string[];
  standorte: Standort[];
  saele: Saal[];
  anweisungen: Anweisung[];
  gelesen: string[];
  meldungen: { id: string; text: string; gelesen: boolean; zeit: string }[];
  wuensche: Wunsch[];
  abwesenheiten: Abwesenheit[];
  verfuegbarkeiten: Verfuegbarkeit[];
  antraege: Antrag[];
  angebote: Antrag[];
  angebotsEinsaetze: Einsatz[];
  kommentare: Kommentar[];
  personenNamen: { id: string; name: string }[];
  funktionen: Record<string, boolean>;
}

type Tab = "plan" | "hinweise" | "wuensche" | "tausch" | "zeit" | "meldungen";

export function MitarbeiterPortal() {
  const toast = useToast();
  const [d, setD] = useState<MeinPlan | null>(null);
  const [tab, setTab] = useState<Tab>("plan");
  const laden = useCallback(async () => {
    try {
      setD(await rpc<MeinPlan>("meinPlan"));
    } catch (e) {
      toast("fehler", fehlerText(e).text);
    }
  }, [toast]);
  useEffect(() => {
    void laden();
  }, [laden]);
  const tun = useCallback(
    async <T,>(aktion: string, daten: object, ok: string): Promise<T | null> => {
      try {
        const r = await rpc<T>(aktion, daten);
        toast("ok", ok);
        await laden();
        return r;
      } catch (e) {
        const f = fehlerText(e);
        toast("fehler", f.text, f.details);
        return null;
      }
    },
    [laden, toast],
  );
  if (!d) return <Laden />;
  const ungelesen = d.meldungen.filter((m) => !m.gelesen).length;
  const offeneHinweise = d.anweisungen.filter((a) => !d.gelesen.includes(`${a.id}:${a.version}`)).length;
  return (
    <div className="np-view np-portal">
      <Reiter
        label="Mein Bereich"
        aktiv={tab}
        onWahl={setTab}
        liste={[
          { id: "plan", text: "Mein Plan" },
          { id: "hinweise", text: "Hinweise", zahl: d.funktionen.lesebestaetigung ? offeneHinweise : 0 },
          { id: "wuensche", text: "Wünsche und Abwesenheit" },
          { id: "tausch", text: "Tausch" },
          { id: "zeit", text: "Zeiterfassung" },
          { id: "meldungen", text: "Meldungen", zahl: ungelesen },
        ]}
      />
      {tab === "plan" ? <PlanTab d={d} tun={tun} /> : null}
      {tab === "hinweise" ? <HinweiseTab d={d} tun={tun} /> : null}
      {tab === "wuensche" ? <WuenscheTab d={d} tun={tun} /> : null}
      {tab === "tausch" ? <TauschTab d={d} tun={tun} /> : null}
      {tab === "zeit" ? <ZeitTab d={d} /> : null}
      {tab === "meldungen" ? <MeldungenTab d={d} tun={tun} /> : null}
    </div>
  );
}

type Tun = <T>(aktion: string, daten: object, ok: string) => Promise<T | null>;

function ortText(d: Pick<MeinPlan, "standorte" | "saele">, e: { standort_id: string; saal_id: string | null }) {
  const st = d.standorte.find((s) => s.id === e.standort_id)?.name ?? "";
  const sa = e.saal_id ? d.saele.find((s) => s.id === e.saal_id)?.name : null;
  return sa ? `${sa}, ${st}` : st;
}

function icsExport(d: MeinPlan) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const zeilen = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NaPraM Demo//Dienstplan//DE", "CALSCALE:GREGORIAN"];
  for (const e of d.einsaetze) {
    const dt = (datum: string, uhr: string) => `${datum.replace(/-/g, "")}T${uhr.replace(":", "")}00`;
    zeilen.push(
      "BEGIN:VEVENT",
      `UID:${e.id}-v${e.version}@napram-demo`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Berlin:${dt(e.datum, e.start)}`,
      ...(e.ende ? [`DTEND;TZID=Europe/Berlin:${dt(e.ende_datum ?? e.datum, e.ende)}`] : []),
      `SUMMARY:${TAETIGKEIT_TEXT[e.taetigkeit]} ${ortText(d, e)} (Demo)`,
      `DESCRIPTION:Fantasiedaten. ${e.ende ? "" : "Ende offen. "}Veröffentlichte Version ${d.version?.nummer ?? "-"}.`,
      "END:VEVENT",
    );
  }
  zeilen.push("END:VCALENDAR");
  herunterladen("NaPraM-Demo-Mein-Plan.ics", zeilen.join("\r\n"), "text/calendar;charset=utf-8");
}

function PlanTab({ d, tun }: { d: MeinPlan; tun: Tun }) {
  const [alle, setAlle] = useState(false);
  const [texte, setTexte] = useState<Record<string, string>>({});
  const heute = heuteBerlin();
  const liste = d.einsaetze.filter((e) => alle || e.datum >= heute).sort((a, b) => (a.datum + a.start < b.datum + b.start ? -1 : 1));
  return (
    <>
      <Karte
        titel={`Hallo, ${d.ich.name}`}
        aktionen={
          <>
            <Knopf art="leise" onClick={() => setAlle(!alle)}>
              {alle ? "Nur kommende" : "Auch vergangene"}
            </Knopf>
            <Knopf onClick={() => icsExport(d)}>In Kalender (.ics)</Knopf>
          </>
        }
      >
        <p className="np-muted">
          {d.version ? `Sie sehen den veröffentlichten Plan, Version ${d.version.nummer} vom ${zeitpunktText(d.version.zeit)}.` : "Es ist noch kein Plan veröffentlicht."} Entwürfe der Disposition sind hier nicht sichtbar.
        </p>
      </Karte>
      {!liste.length ? <Leer>Keine Dienste im veröffentlichten Plan.</Leer> : null}
      {liste.map((e) => {
        const b = d.bedarfe.find((x) => x.id === e.bedarf_id);
        const p = b?.programm_id ? d.programme.find((x) => x.id === b.programm_id) : null;
        const ko = d.kommentare.filter((k) => k.einsatz_id === e.id);
        return (
          <article key={e.id} className="np-dienst">
            <p className="np-dienst__tag">{datumLang(e.datum)}</p>
            <h3 className="np-dienst__ort">{ortText(d, e)}</h3>
            <p>
              <strong>Ihr Dienst:</strong> {einsatzZeitText(e)} · {TAETIGKEIT_TEXT[e.taetigkeit]}
              {b ? ` · ${ROLLE_TEXT[b.rolle]}` : ""}
            </p>
            {p ? (
              <p className="np-muted">
                OP-Zeit {zeitspanne(p.op_start, p.op_ende)} · Programm {PROGRAMM_STATUS_TEXT[p.status]}
              </p>
            ) : null}
            {e.status !== "geplant" ? <Chip ton="warn">{e.status === "pruefen" ? `Zu prüfen: ${e.pruefen_grund}` : "Ungeklärt"}</Chip> : null}
            {e.notiz ? <p className="np-muted">{e.notiz}</p> : null}
            <details className="np-details">
              <summary>Rückfragen ({ko.length})</summary>
              <ul className="np-thread">
                {ko.map((k) => (
                  <li key={k.id}>
                    <span className="np-thread__wer">
                      {k.autor_name}, {zeitpunktText(k.zeit)}
                    </span>
                    <span>{k.text}</span>
                  </li>
                ))}
              </ul>
              <form
                className="np-inline-form"
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  const r = await tun("kommentarHinzufuegen", { einsatz_id: e.id, text: texte[e.id] ?? "" }, "Rückfrage gesendet.");
                  if (r) setTexte({ ...texte, [e.id]: "" });
                }}
              >
                <Feld label="Rückfrage an die Disposition" breit>
                  <input required value={texte[e.id] ?? ""} onChange={(ev) => setTexte({ ...texte, [e.id]: ev.target.value })} maxLength={1000} />
                </Feld>
                <Knopf type="submit">Senden</Knopf>
              </form>
            </details>
          </article>
        );
      })}
    </>
  );
}

function HinweiseTab({ d, tun }: { d: MeinPlan; tun: Tun }) {
  const ziel = (a: Anweisung) =>
    a.ziel_typ === "team" ? "An das ganze Team" : a.ziel_typ === "person" ? "An Sie persönlich" : a.ziel_typ === "standort" ? `Standort ${d.standorte.find((s) => s.id === a.ziel_id)?.name ?? ""}` : (() => {
      const e = d.einsaetze.find((x) => x.id === a.ziel_id);
      return e ? `Ihr Dienst am ${datumKurz(e.datum)}` : "Zu einem Dienst";
    })();
  return (
    <Karte titel="Dienstanweisungen">
      <p className="np-muted">Anweisungen sind verbindlich. Wird eine Anweisung geändert, gilt die neue Fassung als noch nicht bestätigt. Lesen ist keine Zustimmung zu einem Tausch.</p>
      {!d.anweisungen.length ? <Leer>Keine Anweisungen.</Leer> : null}
      <ul className="np-karten-liste">
        {d.anweisungen.map((a) => {
          const gelesen = d.gelesen.includes(`${a.id}:${a.version}`);
          return (
            <li key={a.id}>
              <p>
                <strong>{ziel(a)}</strong> · Version {a.version} · {zeitpunktText(a.geaendert)}
              </p>
              <p>{a.text}</p>
              {d.funktionen.lesebestaetigung ? (
                gelesen ? (
                  <Chip ton="ok">Gelesen (Version {a.version})</Chip>
                ) : (
                  <Knopf art="haupt" onClick={() => void tun("lesen", { anweisung_id: a.id, version: a.version }, "Bestätigt.")}>
                    Gelesen und verstanden
                  </Knopf>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </Karte>
  );
}

function WuenscheTab({ d, tun }: { d: MeinPlan; tun: Tun }) {
  const [w, setW] = useState({ typ: "frei" as Wunsch["typ"], datum: heuteBerlin(), standort_id: d.standorte[0]?.id ?? "", text: "" });
  const [v, setV] = useState({ datum: heuteBerlin(), art: "verfuegbar" as Verfuegbarkeit["art"], start: "", ende: "", notiz: "" });
  const [a, setA] = useState({ von: heuteBerlin(), bis: heuteBerlin(), grund: "" });
  return (
    <>
      <Karte titel="Wunsch stellen">
        <p className="np-muted">Ein Wunsch bleibt bis zur Entscheidung ein Wunsch. Er ändert keine Zuweisung.</p>
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            await tun("wunschStellen", { wunsch: w }, "Wunsch gesendet.");
          }}
        >
          <div className="np-form__row">
            <Feld label="Art">
              <select value={w.typ} onChange={(e) => setW({ ...w, typ: e.target.value as Wunsch["typ"] })}>
                <option value="frei">Frei</option>
                <option value="dienst">Dienst</option>
                <option value="standort">Standort</option>
              </select>
            </Feld>
            <Feld label="Tag">
              <input type="date" required value={w.datum} onChange={(e) => setW({ ...w, datum: e.target.value })} />
            </Feld>
            {w.typ === "standort" ? (
              <Feld label="Standort">
                <select value={w.standort_id} onChange={(e) => setW({ ...w, standort_id: e.target.value })}>
                  {d.standorte.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Feld>
            ) : null}
          </div>
          <Feld label="Bemerkung (optional)" breit>
            <input value={w.text} onChange={(e) => setW({ ...w, text: e.target.value })} maxLength={200} />
          </Feld>
          <Knopf art="haupt" type="submit">
            Wunsch senden
          </Knopf>
        </form>
        <ul className="np-karten-liste">
          {d.wuensche.map((x) => (
            <li key={x.id}>
              {WUNSCH_TYP_TEXT[x.typ]} · {datumKurz(x.datum)} · <Chip ton={x.status === "genehmigt" ? "ok" : x.status === "abgelehnt" ? "gap" : "info"}>{WUNSCH_STATUS_TEXT[x.status]}</Chip>
              {x.antwort ? <span className="np-facts__sub">Antwort: {x.antwort}</span> : null}
              {x.status === "offen" ? <Knopf art="leise" onClick={() => void tun("wunschZurueckziehen", { id: x.id }, "Wunsch zurückgezogen.")}>Zurückziehen</Knopf> : null}
            </li>
          ))}
        </ul>
      </Karte>
      <Karte titel="Verfügbarkeit melden">
        <p className="np-muted">Verfügbar heißt nicht eingeteilt. Es entsteht kein Dienst.</p>
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            await tun("verfuegbarkeitSpeichern", { verfuegbarkeit: { ...v, start: v.start || null, ende: v.ende || null } }, "Verfügbarkeit gemeldet.");
          }}
        >
          <div className="np-form__row">
            <Feld label="Tag">
              <input type="date" required value={v.datum} onChange={(e) => setV({ ...v, datum: e.target.value })} />
            </Feld>
            <Feld label="Art">
              <select value={v.art} onChange={(e) => setV({ ...v, art: e.target.value as Verfuegbarkeit["art"] })}>
                {Object.entries(VERF_TEXT).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </Feld>
            <Feld label="Von (optional)">
              <input type="time" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} />
            </Feld>
            <Feld label="Bis (optional)">
              <input type="time" value={v.ende} onChange={(e) => setV({ ...v, ende: e.target.value })} />
            </Feld>
          </div>
          <Knopf art="haupt" type="submit">
            Melden
          </Knopf>
        </form>
        <ul className="np-liste">
          {d.verfuegbarkeiten.map((x) => (
            <li key={x.id}>
              {datumKurz(x.datum)}: {VERF_TEXT[x.art]} {x.start ? `${x.start} bis ${x.ende ?? "offen"}` : ""}{" "}
              <Knopf art="leise" onClick={() => void tun("verfuegbarkeitEntfernen", { id: x.id }, "Entfernt.")}>
                Entfernen
              </Knopf>
            </li>
          ))}
        </ul>
      </Karte>
      <Karte titel="Abwesenheit beantragen">
        <p className="np-muted">Den Grund sehen nur Sie und die Personalverwaltung. Im Plan steht nur „nicht verfügbar“.</p>
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            await tun("abwesenheitSpeichern", { abwesenheit: a }, "Abwesenheit beantragt.");
          }}
        >
          <div className="np-form__row">
            <Feld label="Von">
              <input type="date" required value={a.von} onChange={(e) => setA({ ...a, von: e.target.value })} />
            </Feld>
            <Feld label="Bis">
              <input type="date" required value={a.bis} onChange={(e) => setA({ ...a, bis: e.target.value })} />
            </Feld>
          </div>
          <Feld label="Grund (optional, vertraulich)" breit>
            <input value={a.grund} onChange={(e) => setA({ ...a, grund: e.target.value })} maxLength={200} />
          </Feld>
          <Knopf art="haupt" type="submit">
            Beantragen
          </Knopf>
        </form>
        <ul className="np-liste">
          {d.abwesenheiten.map((x) => (
            <li key={x.id}>
              {datumKurz(x.von)} bis {datumKurz(x.bis)}: {ABW_STATUS_TEXT[x.status]}
              {x.grund ? ` (${x.grund})` : ""}
            </li>
          ))}
        </ul>
      </Karte>
    </>
  );
}

function TauschTab({ d, tun }: { d: MeinPlan; tun: Tun }) {
  const heute = heuteBerlin();
  const [anbieten, setAnbieten] = useState({ einsatz_a: "", art: "tausch" as "tausch" | "uebernahme" });
  const [gegen, setGegen] = useState<Record<string, string>>({});
  const name = (id: string | null) => d.personenNamen.find((p) => p.id === id)?.name ?? "jemand";
  const dienst = (id: string | null) => {
    const e = [...d.einsaetze, ...d.angebotsEinsaetze].find((x) => x.id === id);
    return e ? `${datumKurz(e.datum)}, ${ortText(d, e)}, ${einsatzZeitText(e)}` : "Dienst (nicht im veröffentlichten Plan)";
  };
  const kommende = d.einsaetze.filter((e) => e.datum >= heute);
  if (!d.funktionen.tausch && !d.funktionen.uebernahme && !d.funktionen.boerse) return <Leer>Tausch ist derzeit ausgeschaltet.</Leer>;
  return (
    <>
      <Karte titel="Eigenen Dienst anbieten">
        <p className="np-muted">Ein Angebot ist ein Vorschlag. Erst nach Zustimmung beider Seiten und Genehmigung durch die Disposition ändert sich der Plan.</p>
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            await tun("antragStellen", anbieten, "Angebot veröffentlicht.");
          }}
        >
          <div className="np-form__row">
            <Feld label="Dienst">
              <select required value={anbieten.einsatz_a} onChange={(e) => setAnbieten({ ...anbieten, einsatz_a: e.target.value })}>
                <option value="">Bitte wählen</option>
                {kommende.map((e) => (
                  <option key={e.id} value={e.id}>
                    {datumKurz(e.datum)}, {ortText(d, e)}, {einsatzZeitText(e)}
                  </option>
                ))}
              </select>
            </Feld>
            <Feld label="Art">
              <select value={anbieten.art} onChange={(e) => setAnbieten({ ...anbieten, art: e.target.value as "tausch" | "uebernahme" })}>
                {d.funktionen.tausch ? <option value="tausch">Tausch gegen einen anderen Dienst</option> : null}
                {d.funktionen.uebernahme ? <option value="uebernahme">Übernahme ohne Gegendienst</option> : null}
              </select>
            </Feld>
          </div>
          <Knopf art="haupt" type="submit">
            Anbieten
          </Knopf>
        </form>
      </Karte>
      <Karte titel={`Angebote von Kolleginnen und Kollegen (${d.angebote.length})`}>
        {!d.angebote.length ? <Leer>Keine Angebote für Ihre Berufsgruppe.</Leer> : null}
        <ul className="np-karten-liste">
          {d.angebote.map((a) => (
            <li key={a.id}>
              <p>
                <strong>{ANTRAG_ART_TEXT[a.art]}</strong> von {name(a.anbieter_id)}: {dienst(a.einsatz_a)}
              </p>
              {a.art === "tausch" ? (
                <Feld label="Ihr Gegendienst">
                  <select value={gegen[a.id] ?? ""} onChange={(e) => setGegen({ ...gegen, [a.id]: e.target.value })}>
                    <option value="">Bitte wählen</option>
                    {kommende.map((e) => (
                      <option key={e.id} value={e.id}>
                        {datumKurz(e.datum)}, {ortText(d, e)}, {einsatzZeitText(e)}
                      </option>
                    ))}
                  </select>
                </Feld>
              ) : null}
              <Knopf
                art="haupt"
                disabled={a.art === "tausch" && !gegen[a.id]}
                onClick={() => void tun("antragInteresse", { id: a.id, einsatz_b: gegen[a.id] }, "Interesse gesendet. Die andere Person muss zustimmen.")}
              >
                Interesse melden
              </Knopf>
            </li>
          ))}
        </ul>
      </Karte>
      {d.funktionen.boerse ? (
        <Karte titel="Offene Plätze (Dienstbörse)">
          {!d.offenePlaetze.length ? <Leer>Keine offenen Plätze für Ihre Berufsgruppe.</Leer> : null}
          <ul className="np-karten-liste">
            {d.offenePlaetze.map((id) => {
              const b = d.bedarfe.find((x) => x.id === id);
              if (!b) return null;
              return (
                <li key={id}>
                  {datumKurz(b.datum)}, {ortText(d, b)}, {ROLLE_TEXT[b.rolle]}, {zeitspanne(b.start, b.ende)}{" "}
                  <Knopf onClick={() => void tun("antragStellen", { art: "boerse", bedarf_id: id }, "Bewerbung gesendet.")}>Bewerben</Knopf>
                </li>
              );
            })}
          </ul>
        </Karte>
      ) : null}
      <Karte titel="Meine Vorgänge">
        {!d.antraege.length ? <Leer>Keine Vorgänge.</Leer> : null}
        <ul className="np-karten-liste">
          {d.antraege.map((a) => (
            <li key={a.id}>
              <p>
                <strong>{ANTRAG_ART_TEXT[a.art]}</strong> · <Chip ton={a.status === "genehmigt" ? "ok" : ["abgelehnt", "ungueltig"].includes(a.status) ? "gap" : "info"}>{ANTRAG_STATUS_TEXT[a.status]}</Chip>
              </p>
              {a.einsatz_a ? <p>Angebotener Dienst: {dienst(a.einsatz_a)}</p> : null}
              {a.einsatz_b ? <p>Gegendienst: {dienst(a.einsatz_b)}</p> : null}
              {a.interessent_id && a.anbieter_id ? <p className="np-muted">Beteiligt: {name(a.anbieter_id)} und {name(a.interessent_id)}</p> : null}
              {a.entscheidung ? <p className="np-muted">Entscheidung: {a.entscheidung}</p> : null}
              <div className="np-form__actions">
                {a.status === "beantragt" && a.anbieter_id === d.ich.id ? (
                  <>
                    <Knopf art="haupt" onClick={() => void tun("antragAntworten", { id: a.id, zustimmen: true }, "Zugestimmt. Jetzt entscheidet die Disposition.")}>
                      Zustimmen
                    </Knopf>
                    <Knopf onClick={() => void tun("antragAntworten", { id: a.id, zustimmen: false }, "Abgelehnt.")}>Ablehnen</Knopf>
                  </>
                ) : null}
                {["angeboten", "beantragt", "zur_freigabe"].includes(a.status) ? (
                  <Bestaetigen art="leise" text="Zurückziehen" frage="Zurückziehen?" onJa={() => void tun("antragZurueckziehen", { id: a.id }, "Zurückgezogen.")} />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Karte>
    </>
  );
}

interface MeineZeiten {
  ereignisse: StempelEreignis[];
  korrekturen: Korrektur[];
  geplant: Einsatz[];
}

function ZeitTab({ d }: { d: MeinPlan }) {
  const toast = useToast();
  const [z, setZ] = useState<MeineZeiten | null>(null);
  const [sendet, setSendet] = useState(false);
  const offeneAnfrage = useRef<{ art: string; id: string } | null>(null);
  const [k, setK] = useState({ datum: heuteBerlin(), start: "", ende: "", pause_min: "", grund: "", folgetag: false });
  const laden = useCallback(async () => {
    try {
      setZ(await rpc<MeineZeiten>("meineZeiten"));
    } catch (e) {
      toast("fehler", fehlerText(e).text);
    }
  }, [toast]);
  useEffect(() => {
    void laden();
  }, [laden]);
  if (!z) return <Laden />;
  const grenze = Date.now() - 20 * 3600 * 1000;
  const letzte = [...z.ereignisse].filter((e) => new Date(e.zeit).getTime() > grenze).sort((a, b) => (a.zeit < b.zeit ? -1 : 1)).pop() ?? null;
  const zustand = zustandNach(letzte?.art ?? null);
  const stempeln = async (art: StempelEreignis["art"]) => {
    if (sendet) return;
    setSendet(true);
    // Dieselbe Anfragekennung bei Wiederholung: Doppelklick oder erneutes Senden erzeugt keine Doppelbuchung.
    if (!offeneAnfrage.current || offeneAnfrage.current.art !== art) offeneAnfrage.current = { art, id: neueAnfrageId() };
    try {
      const r = await rpc<{ zeit: string; wiederholt?: boolean }>("stempeln", { art, anfrage_id: offeneAnfrage.current.id });
      offeneAnfrage.current = null;
      toast("ok", `${STEMPEL_TEXT[art]} um ${berlin(r.zeit).uhr} Uhr.${r.wiederholt ? " (Bereits erfasst, nicht doppelt gebucht.)" : ""}`);
      await laden();
    } catch (e) {
      const f = fehlerText(e);
      toast("fehler", f.text + (f.text.startsWith("Keine Verbindung") ? " Bitte erneut drücken; es wird nicht doppelt gebucht." : ""));
      if (!f.text.startsWith("Keine Verbindung")) offeneAnfrage.current = null;
    } finally {
      setSendet(false);
    }
  };
  const sch = schichten(z.ereignisse).reverse();
  const heute = heuteBerlin();
  const heuteGeplant = z.geplant.filter((e) => e.datum === heute);
  return (
    <>
      <Karte titel="Stempeln">
        <p className="np-zustand" aria-live="polite">
          Zustand: <strong>{zustand === "arbeitet" ? "Eingestempelt, Sie arbeiten" : zustand === "pause" ? "In Pause" : "Nicht eingestempelt"}</strong>
          {letzte ? ` (seit ${berlin(letzte.zeit).uhr} Uhr)` : ""}
        </p>
        <p className="np-muted">Geplant heute: {heuteGeplant.length ? heuteGeplant.map((e) => `${einsatzZeitText(e)} (${ortText(d, e)})`).join("; ") : "kein Dienst im veröffentlichten Plan"}</p>
        <div className="np-stempel">
          <Knopf art="haupt" disabled={sendet || zustand !== "aus"} onClick={() => void stempeln("ein")}>
            Einstempeln
          </Knopf>
          <Knopf disabled={sendet || zustand !== "arbeitet"} onClick={() => void stempeln("pause_start")}>
            Pause beginnen
          </Knopf>
          <Knopf disabled={sendet || zustand !== "pause"} onClick={() => void stempeln("pause_ende")}>
            Pause beenden
          </Knopf>
          <Knopf art="gefahr" disabled={sendet || zustand !== "arbeitet"} onClick={() => void stempeln("aus")}>
            Ausstempeln
          </Knopf>
        </div>
        <p className="np-muted">Die Uhrzeit setzt der Server. Es wird kein Standort erfasst. Fehlende Buchungen werden nicht ergänzt, Pausen nicht automatisch abgezogen.</p>
      </Karte>
      <Karte titel="Meine erfassten Zeiten">
        {!sch.length ? <Leer>Noch keine Buchungen.</Leer> : null}
        <ul className="np-karten-liste">
          {sch.slice(0, 14).map((s, i) => {
            const fr = z.korrekturen.filter((x) => x.datum === s.tag && x.status === "genehmigt").sort((a, b) => b.version - a.version)[0];
            const offen = z.korrekturen.some((x) => x.datum === s.tag && x.status === "beantragt");
            return (
              <li key={i}>
                <p>
                  <strong>{datumKurz(s.tag)}</strong>: {berlin(s.ein).uhr} bis {s.aus ? `${berlin(s.aus).uhr}${berlin(s.aus).datum > berlin(s.ein).datum ? " (+1 Tag)" : ""}` : "Ausstempeln fehlt"}, Pause {s.pauseMin} Min., Arbeitszeit {dauerText(s.arbeitMin)}
                </p>
                {s.hinweise.map((h, j) => (
                  <p key={j} className="np-gap">
                    {h}
                  </p>
                ))}
                <p className="np-muted">
                  {fr ? `Freigegeben: ${fr.start} bis ${korrekturEndeText(fr)}, Pause ${fr.pause_min ?? 0} Min. (Version ${fr.version})` : "Noch nicht freigegeben."}
                  {offen ? " · Neue Korrektur offen (Freigabe ausstehend)." : ""}
                </p>
              </li>
            );
          })}
        </ul>
      </Karte>
      <Karte titel="Korrektur beantragen">
        <p className="np-muted">Die ursprüngliche Buchung bleibt erhalten. Die Zeitprüfung entscheidet.</p>
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            try {
              await rpc("korrekturBeantragen", { ...k, ende: k.ende || null, pause_min: k.pause_min === "" ? null : Number(k.pause_min) });
              toast("ok", "Korrektur beantragt.");
              await laden();
            } catch (e) {
              const f = fehlerText(e);
              toast("fehler", f.text, f.details);
            }
          }}
        >
          <div className="np-form__row">
            <Feld label="Tag">
              <input type="date" required value={k.datum} onChange={(e) => setK({ ...k, datum: e.target.value })} />
            </Feld>
            <Feld label="Beginn">
              <input type="time" required value={k.start} onChange={(e) => setK({ ...k, start: e.target.value })} />
            </Feld>
            <Feld label="Ende">
              <input type="time" value={k.ende} onChange={(e) => setK({ ...k, ende: e.target.value })} />
            </Feld>
            <Feld label="Pause in Minuten">
              <input type="number" min={0} max={600} value={k.pause_min} onChange={(e) => setK({ ...k, pause_min: e.target.value })} />
            </Feld>
          </div>
          <label className="np-check">
            <input type="checkbox" checked={k.folgetag} onChange={(e) => setK({ ...k, folgetag: e.target.checked })} />
            Endet am Folgetag (Nachtdienst über Mitternacht)
          </label>
          <Feld label="Grund" breit>
            <input required value={k.grund} onChange={(e) => setK({ ...k, grund: e.target.value })} maxLength={300} />
          </Feld>
          <Knopf art="haupt" type="submit">
            Korrektur beantragen
          </Knopf>
        </form>
        <ul className="np-liste">
          {z.korrekturen
            .filter((x) => x.art === "korrektur")
            .map((x) => (
              <li key={x.id}>
                {datumKurz(x.datum)}: {x.start} bis {korrekturEndeText(x)}, {x.grund} · <Chip ton={x.status === "genehmigt" ? "ok" : x.status === "abgelehnt" ? "gap" : "info"}>{x.status}</Chip>
                {x.entscheidung ? ` (${x.entscheidung})` : ""}
              </li>
            ))}
        </ul>
      </Karte>
    </>
  );
}

function MeldungenTab({ d, tun }: { d: MeinPlan; tun: Tun }) {
  return (
    <Karte titel="Meldungen" aktionen={d.meldungen.some((m) => !m.gelesen) ? <Knopf art="leise" onClick={() => void tun("meldungGelesen", { alle: true }, "Alle als gelesen markiert.")}>Alle gelesen</Knopf> : null}>
      <p className="np-muted">Meldungen enthalten keine vertraulichen Details. Gelesen heißt nicht zugestimmt.</p>
      {!d.meldungen.length ? <Leer>Keine Meldungen.</Leer> : null}
      <ul className="np-karten-liste">
        {d.meldungen.map((m) => (
          <li key={m.id} className={m.gelesen ? "np-inaktiv" : ""}>
            <p>
              <span className="np-muted">{zeitpunktText(m.zeit)}</span> {m.gelesen ? null : <Chip ton="info">neu</Chip>}
            </p>
            <p>{m.text}</p>
            {!m.gelesen ? (
              <Knopf art="leise" onClick={() => void tun("meldungGelesen", { id: m.id }, "Als gelesen markiert.")}>
                Als gelesen markieren
              </Knopf>
            ) : null}
          </li>
        ))}
      </ul>
    </Karte>
  );
}
