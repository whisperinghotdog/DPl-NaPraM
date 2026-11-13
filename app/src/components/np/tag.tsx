// Tagesansicht der Disposition: Bedarf und Besetzung je Standort und Saal, Details, Bearbeiten, Vorschläge.
import { useMemo, useState } from "react";
import {
  EINSATZ_STATUS_TEXT,
  PROGRAMM_ART_TEXT,
  PROGRAMM_STATUS_TEXT,
  ROLLE_TEXT,
  TAETIGKEIT_TEXT,
  TYP_TEXT,
  datumKurz,
  datumLang,
  einsatzZeitText,
  heuteBerlin,
  istGueltigesDatum,
  rollenBedarf,
  tagVerschieben,
  uhrAusMinuten,
  zeitpunktText,
  zeitspanne,
  type Bedarf,
  type Einsatz,
  type Programm,
} from "../../lib/np/typen";
import { abdeckung, hausregel, kandidaten, pruefeZeitraum, type Befund } from "../../lib/np/pruefungen";
import { BedarfFormular, EinsatzFormular, ProgrammFormular } from "./formulare";
import { Befunde, BesetztChip, Bestaetigen, Chip, Fakt, Feld, Knopf, Laden, Leer, Schublade, darf, useApp } from "./ui";
import { IconArzt, IconOffenesEnde, IconPfeil, IconPflege, IconStandort, IconStudent, IconUhr } from "../np-icons";

export type Auswahl =
  | { typ: "einsatz"; id: string; bearbeiten?: boolean }
  | { typ: "bedarf"; id: string }
  | { typ: "programm"; id: string }
  | { typ: "neuerEinsatz"; vorgabe: Partial<Einsatz> }
  | { typ: "neuesProgramm"; vorgabe?: Partial<Programm> };

export function DatumWahl({ datum, setDatum }: { datum: string; setDatum: (d: string) => void }) {
  return (
    <div className="np-datefield">
      <label htmlFor="np-datum" className="np-label">
        Datum
      </label>
      <div className="np-datefield__row">
        <button type="button" className="np-stepper" aria-label="Vorheriger Tag" onClick={() => setDatum(tagVerschieben(datum, -1))}>
          <IconPfeil richtung="links" />
        </button>
        <input
          id="np-datum"
          type="date"
          className="np-dateinput"
          value={datum}
          onChange={(e) => {
            if (istGueltigesDatum(e.target.value)) setDatum(e.target.value);
          }}
        />
        <button type="button" className="np-stepper" aria-label="Nächster Tag" onClick={() => setDatum(tagVerschieben(datum, 1))}>
          <IconPfeil richtung="rechts" />
        </button>
        <button type="button" className="np-dayjump" onClick={() => setDatum(heuteBerlin())}>
          Heute
        </button>
      </div>
      <p className="np-datefield__long">{datumLang(datum)}</p>
    </div>
  );
}

function zaehle(liste: Befund[]) {
  return {
    sperre: liste.filter((b) => b.schwere === "sperre").length,
    hinweis: liste.filter((b) => b.schwere === "hinweis").length,
    ungeklaert: liste.filter((b) => b.schwere === "ungeklaert").length,
  };
}

export function TagAnsicht({
  datum,
  setDatum,
  markiert,
  standort,
  setStandort,
}: {
  datum: string;
  setDatum: (d: string) => void;
  markiert: Set<string>;
  standort: string;
  setStandort: (s: string) => void;
}) {
  const { plan, konto } = useApp();
  const [personFilter, setPersonFilter] = useState("");
  const [auswahl, setAuswahl] = useState<Auswahl | null>(null);
  const pruefung = useMemo(() => (plan ? pruefeZeitraum(plan, datum, datum) : null), [plan, datum]);
  if (!plan || !pruefung) return <Laden />;
  const darfPlanen = darf(konto, "dispo");

  const programme = plan.programme.filter((p) => p.datum === datum && (standort === "alle" || p.standort_id === standort));
  const bedarfe = plan.bedarfe.filter((b) => b.datum === datum && (standort === "alle" || b.standort_id === standort));
  const einsaetze = plan.einsaetze.filter((e) => e.datum === datum && (standort === "alle" || e.standort_id === standort));
  const zeigtEinsatz = (e: Einsatz) => !personFilter || e.person_id === personFilter;

  const standorte = plan.standorte.filter(
    (s) => programme.some((p) => p.standort_id === s.id) || bedarfe.some((b) => b.standort_id === s.id) || einsaetze.some((e) => e.standort_id === s.id),
  );
  const offenGesamt = bedarfe.reduce((n, b) => n + (pruefung.bedarf.get(b.id)?.unbesetzt ?? 0), 0);
  const alleBefunde = pruefung.alle;
  const z = zaehle(alleBefunde);

  return (
    <div className="np-view">
      <section className="np-controls" aria-label="Tag und Filter wählen">
        <DatumWahl datum={datum} setDatum={setDatum} />
        <Feld label="Standort">
          <select value={standort} onChange={(e) => setStandort(e.target.value)}>
            <option value="alle">Alle Standorte</option>
            {plan.standorte.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Feld>
        <Feld label="Person">
          <select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)}>
            <option value="">Alle Personen</option>
            {plan.personen.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Feld>
        {darfPlanen ? (
          <div className="np-controls__actions">
            <Knopf art="haupt" onClick={() => setAuswahl({ typ: "neuerEinsatz", vorgabe: { datum } })}>
              Neuer Einsatz
            </Knopf>
            <Knopf onClick={() => setAuswahl({ typ: "neuesProgramm" })}>Neues OP-Programm</Knopf>
            <Knopf art="leise" onClick={() => window.print()}>
              Drucken
            </Knopf>
          </div>
        ) : null}
      </section>

      <div className="np-summary">
        <p className="np-summary__count" aria-live="polite">
          {datumLang(datum)}: {programme.length} {programme.length === 1 ? "Programm" : "Programme"}, {bedarfe.reduce((n, b) => n + b.anzahl, 0)} Bedarfsplätze, davon {offenGesamt} unbesetzt
        </p>
        <p className="np-summary__hint">
          {z.sperre ? `${z.sperre} Sperren, ` : ""}
          {z.hinweis} Hinweise, {z.ungeklaert} ungeklärt.{" "}
          {z.ungeklaert || z.hinweis ? "Nicht alles ist geprüft." : "Keine Befunde zu den festgelegten Regeln."} Klick oder Eingabetaste öffnet Details.
        </p>
      </div>

      {standorte.length === 0 ? (
        <div className="np-empty">
          <p className="np-empty__title">Für {datumLang(datum)} gibt es keine Einträge.</p>
          <p className="np-empty__text">Keine Einträge heißt nicht „alle frei“. Es ist für diesen Tag nur nichts erfasst.</p>
        </div>
      ) : (
        <div className="np-board">
          {standorte.map((s) => {
            const sp = programme.filter((p) => p.standort_id === s.id);
            const sb = bedarfe.filter((b) => b.standort_id === s.id);
            const se = einsaetze.filter((e) => e.standort_id === s.id);
            const saalIds = new Set<string>([...sp.map((p) => p.saal_id ?? ""), ...sb.map((b) => b.saal_id ?? ""), ...se.map((e) => e.saal_id ?? "")]);
            const reihen = plan.saele.filter((sa) => saalIds.has(sa.id));
            const ohneSaal = se.filter((e) => !e.saal_id);
            return (
              <section key={s.id} className="np-site" aria-labelledby={`np-site-${s.id}`}>
                <header className="np-site__head">
                  <div className="np-site__title">
                    <IconStandort />
                    <h2 id={`np-site-${s.id}`}>{s.name}</h2>
                  </div>
                  <p className="np-site__note">{s.hinweis}</p>
                </header>
                <ul className="np-rooms">
                  {reihen.map((sa) => {
                    const prog = sp.find((p) => p.saal_id === sa.id) ?? null;
                    const rb = sb.filter((b) => b.saal_id === sa.id);
                    const re = se.filter((e) => e.saal_id === sa.id);
                    const ohneBedarf = re.filter((e) => !e.bedarf_id || !rb.some((b) => b.id === e.bedarf_id));
                    if (personFilter && !re.some(zeigtEinsatz)) return null;
                    return (
                      <li key={sa.id} className="np-room np-room--flex">
                        <div className="np-room__info">
                          {prog ? (
                            <button type="button" className="np-room__btn" onClick={() => setAuswahl({ typ: "programm", id: prog.id })} aria-haspopup="dialog">
                              <span className="np-room__name">{sa.name}</span>
                              <span className="np-sr">: Programm öffnen</span>
                            </button>
                          ) : (
                            <h3 className="np-room__name">{sa.name}</h3>
                          )}
                          {prog ? (
                            <>
                              <p className="np-room__op">
                                <IconUhr />
                                <span>
                                  <span className="np-room__oplabel">OP-Zeit (fiktiv)</span>
                                  <span className="np-time">{zeitspanne(prog.op_start, prog.op_ende)}</span>
                                </span>
                              </p>
                              <p className="np-room__tags">
                                <span className={`np-sitetype np-sitetype--${prog.art}`}>{PROGRAMM_ART_TEXT[prog.art]}</span>
                                <Chip ton={prog.status === "bestaetigt" ? "ok" : prog.status === "abgesagt" ? "gap" : "info"}>{PROGRAMM_STATUS_TEXT[prog.status]}</Chip>
                              </p>
                              {prog.meldung ? <p className="np-room__meldung">{prog.meldung}</p> : null}
                              {prog.status === "abgesagt" ? <p className="np-room__meldung np-gap">Abgesagt: {prog.absage_grund}</p> : null}
                            </>
                          ) : (
                            <p className="np-room__meldung">Ohne OP-Programm</p>
                          )}
                        </div>
                        <div className="np-room__bedarfe">
                          {rb.map((b) => {
                            const ab = pruefung.bedarf.get(b.id);
                            const zugeordnet = re.filter((e) => e.bedarf_id === b.id).sort((x, y) => (x.start < y.start ? -1 : 1));
                            const sichtbar = zugeordnet.filter(zeigtEinsatz);
                            const luecken = ab?.segmente.filter((s2) => s2.status === "luecke") ?? [];
                            return (
                              <div key={b.id} className={markiert.has(b.id) ? "np-bedarf np-bedarf--neu" : "np-bedarf"}>
                                <button type="button" className="np-bedarf__kopf" onClick={() => setAuswahl({ typ: "bedarf", id: b.id })} aria-haspopup="dialog">
                                  {b.rolle === "arzt" ? <IconArzt /> : <IconPflege />}
                                  <span>
                                    {ROLLE_TEXT[b.rolle]} · {zeitspanne(b.start, b.ende)} · {b.anzahl} benötigt
                                  </span>
                                  {markiert.has(b.id) ? <span className="np-slot__neu">Gerade geändert</span> : null}
                                </button>
                                <div className="np-bedarf__plaetze">
                                  {sichtbar.map((e) => (
                                    <EinsatzKarte key={e.id} e={e} befunde={pruefung.einsatz.get(e.id) ?? []} neu={markiert.has(e.id)} onOpen={() => setAuswahl({ typ: "einsatz", id: e.id })} />
                                  ))}
                                  {!personFilter
                                    ? (ab?.offenePlaetze ?? 0) > 0
                                      ? Array.from({ length: ab?.offenePlaetze ?? 0 }, (_, i) => (
                                          <button key={i} type="button" className="np-slot np-slot--gap" aria-haspopup="dialog" onClick={() => setAuswahl({ typ: "bedarf", id: b.id })}>
                                            <span className="np-slot__role">{ROLLE_TEXT[b.rolle]}</span>
                                            <span className="np-slot__person">Niemand eingeteilt</span>
                                            <span className="np-slot__foot">
                                              <BesetztChip besetzt={false} />
                                              {darfPlanen ? <span className="np-slot__rule">Vorschläge ansehen</span> : null}
                                            </span>
                                          </button>
                                        ))
                                      : luecken.map((lu, i) => (
                                          <button key={`l${i}`} type="button" className="np-slot np-slot--gap" aria-haspopup="dialog" onClick={() => setAuswahl({ typ: "bedarf", id: b.id })}>
                                            <span className="np-slot__role">{ROLLE_TEXT[b.rolle]} · Zeitlücke</span>
                                            <span className="np-slot__person">
                                              {uhrAusMinuten(lu.von)} bis {uhrAusMinuten(lu.bis)} offen
                                            </span>
                                            <span className="np-slot__foot">
                                              <BesetztChip besetzt={false} />
                                              {darfPlanen ? <span className="np-slot__rule">Lücke besetzen</span> : null}
                                            </span>
                                          </button>
                                        ))
                                    : null}
                                </div>
                                {!personFilter && ab?.befunde.length ? (
                                  <ul className="np-bedarf__befunde">
                                    {ab.befunde.map((f, i) => (
                                      <li key={i} className={`np-befund--${f.schwere}`}>
                                        {f.text}
                                      </li>
                                    ))}
                                  </ul>
                                ) : null}
                              </div>
                            );
                          })}
                          {ohneBedarf.filter(zeigtEinsatz).length ? (
                            <div className="np-bedarf np-bedarf--extra">
                              <p className="np-bedarf__kopf np-bedarf__kopf--text">Ohne Bedarfszuordnung (zusätzlich, schließt keinen Platz)</p>
                              <div className="np-bedarf__plaetze">
                                {ohneBedarf.filter(zeigtEinsatz).map((e) => (
                                  <EinsatzKarte key={e.id} e={e} befunde={pruefung.einsatz.get(e.id) ?? []} neu={markiert.has(e.id)} onOpen={() => setAuswahl({ typ: "einsatz", id: e.id })} />
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                  {ohneSaal.filter(zeigtEinsatz).length ? (
                    <li className="np-room np-room--flex">
                      <div className="np-room__info">
                        <h3 className="np-room__name">Weitere Einsätze</h3>
                        <p className="np-room__meldung">Teamtag, Besprechung und andere Aufgaben ohne OP-Programm</p>
                      </div>
                      <div className="np-room__bedarfe">
                        <div className="np-bedarf__plaetze">
                          {ohneSaal.filter(zeigtEinsatz).map((e) => (
                            <EinsatzKarte key={e.id} e={e} befunde={pruefung.einsatz.get(e.id) ?? []} neu={markiert.has(e.id)} onOpen={() => setAuswahl({ typ: "einsatz", id: e.id })} />
                          ))}
                        </div>
                      </div>
                    </li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <AuswahlSchublade auswahl={auswahl} setAuswahl={setAuswahl} datum={datum} />
    </div>
  );
}

function EinsatzKarte({ e, befunde, neu, onOpen }: { e: Einsatz; befunde: Befund[]; neu: boolean; onOpen: () => void }) {
  const { plan } = useApp();
  const p = plan?.personen.find((x) => x.id === e.person_id);
  const z = zaehle(befunde);
  const klassen = ["np-slot", e.status === "pruefen" ? "np-slot--pruefen" : "", neu ? "np-slot--neu" : ""].filter(Boolean).join(" ");
  return (
    <button type="button" className={klassen} aria-haspopup="dialog" onClick={onOpen}>
      <span className="np-slot__role">
        {TAETIGKEIT_TEXT[e.taetigkeit]}
        {neu ? <span className="np-slot__neu">Gerade geändert</span> : null}
      </span>
      <span className="np-slot__person">{p?.name ?? "Unbekannt"}</span>
      <span className="np-slot__tags">
        {p?.typ === "studierend" ? (
          <span className="np-slot__student">
            <IconStudent />
            Studierende
          </span>
        ) : null}
        {e.einarbeitung ? <span className="np-slot__student">Einarbeitung</span> : null}
        {e.quelle === "import" ? <span className="np-slot__student">Aus Excel</span> : null}
        {e.abschnitte.length ? <span className="np-slot__student">{e.abschnitte.length} Abschnitte</span> : null}
      </span>
      <span className="np-slot__shift">
        Dienst {e.start} bis{" "}
        {e.ende ?? (
          <span className="np-openend">
            <IconOffenesEnde />
            Ende offen
          </span>
        )}
      </span>
      <span className="np-slot__foot">
        {e.status === "geplant" ? <BesetztChip besetzt /> : <Chip ton={e.status === "pruefen" ? "warn" : "info"}>{EINSATZ_STATUS_TEXT[e.status]}</Chip>}
        {z.sperre ? <Chip ton="gap">{z.sperre} Sperre</Chip> : null}
        {z.hinweis ? <Chip ton="warn">{z.hinweis} Hinweis{z.hinweis > 1 ? "e" : ""}</Chip> : null}
        {z.ungeklaert ? <Chip ton="info">{z.ungeklaert} ungeklärt</Chip> : null}
      </span>
      <span className="np-sr">. Details öffnen</span>
    </button>
  );
}

export function AuswahlSchublade({ auswahl, setAuswahl, datum }: { auswahl: Auswahl | null; setAuswahl: (a: Auswahl | null) => void; datum: string }) {
  const { plan } = useApp();
  if (!plan) return null;
  let titel = "";
  let untertitel = "";
  let inhalt = null;
  const zu = () => setAuswahl(null);
  if (auswahl?.typ === "einsatz") {
    const e = plan.einsaetze.find((x) => x.id === auswahl.id);
    if (e) {
      const p = plan.personen.find((x) => x.id === e.person_id);
      titel = `${p?.name ?? "Einsatz"}, ${TAETIGKEIT_TEXT[e.taetigkeit]}`;
      untertitel = datumLang(e.datum);
      inhalt = auswahl.bearbeiten ? (
        <EinsatzFormular alt={e} vorgabe={{}} onFertig={() => setAuswahl({ typ: "einsatz", id: e.id })} onAbbrechen={() => setAuswahl({ typ: "einsatz", id: e.id })} />
      ) : (
        <EinsatzDetail e={e} onBearbeiten={() => setAuswahl({ typ: "einsatz", id: e.id, bearbeiten: true })} onEntfernt={zu} />
      );
    } else {
      titel = "Einsatz";
      inhalt = <Leer>Dieser Einsatz existiert nicht mehr.</Leer>;
    }
  } else if (auswahl?.typ === "bedarf") {
    const b = plan.bedarfe.find((x) => x.id === auswahl.id);
    if (b) {
      titel = `${ROLLE_TEXT[b.rolle]}, ${plan.saele.find((s) => s.id === b.saal_id)?.name ?? "Standort"}`;
      untertitel = datumLang(b.datum);
      inhalt = <BedarfDetail b={b} onEinplanen={(v) => setAuswahl({ typ: "neuerEinsatz", vorgabe: v })} onEntfernt={zu} />;
    }
  } else if (auswahl?.typ === "programm") {
    const p = plan.programme.find((x) => x.id === auswahl.id);
    if (p) {
      titel = `OP-Programm ${plan.saele.find((s) => s.id === p.saal_id)?.name ?? ""}`;
      untertitel = datumLang(p.datum);
      inhalt = <ProgrammDetail p={p} onFertig={zu} />;
    }
  } else if (auswahl?.typ === "neuerEinsatz") {
    titel = "Neuer Einsatz";
    untertitel = "Person individuell planen";
    inhalt = <EinsatzFormular alt={null} vorgabe={{ datum, ...auswahl.vorgabe }} onFertig={(e) => setAuswahl({ typ: "einsatz", id: e.id })} onAbbrechen={zu} />;
  } else if (auswahl?.typ === "neuesProgramm") {
    titel = "Neues OP-Programm";
    untertitel = "Bedarf eines Standorts erfassen";
    inhalt = <ProgrammFormular alt={null} vorgabe={{ datum, ...auswahl.vorgabe }} onFertig={zu} onAbbrechen={zu} />;
  }
  return (
    <Schublade offen={!!auswahl} titel={titel} untertitel={untertitel} onClose={zu}>
      {inhalt}
    </Schublade>
  );
}

function EinsatzDetail({ e, onBearbeiten, onEntfernt }: { e: Einsatz; onBearbeiten: () => void; onEntfernt: () => void }) {
  const { plan, konto, ausfuehren } = useApp();
  const [kommentar, setKommentar] = useState("");
  const [anweisung, setAnweisung] = useState("");
  if (!plan) return null;
  const p = plan.personen.find((x) => x.id === e.person_id);
  const b = e.bedarf_id ? plan.bedarfe.find((x) => x.id === e.bedarf_id) : null;
  const prog = b?.programm_id ? plan.programme.find((x) => x.id === b.programm_id) : null;
  const st = plan.standorte.find((x) => x.id === e.standort_id);
  const sa = plan.saele.find((x) => x.id === e.saal_id);
  const befunde = pruefeZeitraum(plan, e.datum, e.datum).einsatz.get(e.id) ?? [];
  const h = hausregel(plan, e);
  const kommentare = plan.kommentare.filter((k) => k.einsatz_id === e.id);
  const anweisungen = plan.anweisungen.filter(
    (a) =>
      a.aktiv &&
      ((a.ziel_typ === "einsatz" && a.ziel_id === e.id) ||
        (a.ziel_typ === "person" && a.ziel_id === e.person_id) ||
        (a.ziel_typ === "standort" && a.ziel_id === e.standort_id) ||
        a.ziel_typ === "team"),
  );
  const darfPlanen = darf(konto, "dispo");
  return (
    <div className="np-detail">
      <dl className="np-facts">
        <Fakt label="Status">
          {e.status === "geplant" ? <BesetztChip besetzt /> : <Chip ton={e.status === "pruefen" ? "warn" : "info"}>{EINSATZ_STATUS_TEXT[e.status]}</Chip>}
          {e.pruefen_grund ? <span className="np-facts__sub">{e.pruefen_grund}</span> : null}
        </Fakt>
        <Fakt label="Person">
          <strong>{p?.name}</strong>
          <span className="np-facts__sub">{p ? `${p.bezeichnung}, ${TYP_TEXT[p.typ]}` : ""}</span>
        </Fakt>
        <Fakt label="Ort">
          {st?.name}
          {sa ? `, ${sa.name}` : ""}
        </Fakt>
        {prog ? (
          <Fakt label="OP-Programm">
            <strong>
              {PROGRAMM_ART_TEXT[prog.art]}, {PROGRAMM_STATUS_TEXT[prog.status]}
            </strong>
            <span className="np-facts__sub">OP-Zeit (fiktiv): {zeitspanne(prog.op_start, prog.op_ende)}</span>
            {prog.meldung ? <span className="np-facts__sub">{prog.meldung}</span> : null}
          </Fakt>
        ) : null}
        <Fakt label="Benötigte Rolle">
          {b ? (
            <>
              <strong>
                {ROLLE_TEXT[b.rolle]} ({b.anzahl} benötigt, Abdeckung {zeitspanne(b.start, b.ende)})
              </strong>
              <span className="np-facts__sub">{rollenBedarf(b.rolle)}</span>
              {b.quali ? <span className="np-facts__sub">Qualifikation: {b.quali}</span> : null}
            </>
          ) : (
            "Ohne Bedarfszuordnung (zusätzlich)"
          )}
        </Fakt>
        <Fakt label="Geplante Dienstzeit (fiktiv)">
          <span className="np-time">{einsatzZeitText(e)}</span>
          <span className="np-facts__sub">Die Dienstzeit der Person ist ein eigener Wert, unabhängig von der OP-Zeit.</span>
        </Fakt>
        {e.abschnitte.length ? (
          <Fakt label="Abschnitte">
            <ol className="np-liste">
              {e.abschnitte.map((a, i) => (
                <li key={i}>
                  {a.start} bis {a.ende ?? "offen"}: {plan.standorte.find((x) => x.id === a.standort_id)?.name}
                  {a.saal_id ? `, ${plan.saele.find((x) => x.id === a.saal_id)?.name}` : ""} ({TAETIGKEIT_TEXT[a.taetigkeit]})
                </li>
              ))}
            </ol>
          </Fakt>
        ) : null}
        {e.einarbeitung ? (
          <Fakt label="Einarbeitung">Betreut durch {plan.personen.find((x) => x.id === e.betreuer_id)?.name ?? "noch offen"}</Fakt>
        ) : null}
        {e.notiz ? <Fakt label="Notiz">{e.notiz}</Fakt> : null}
        <Fakt label="Herkunft">
          {e.quelle === "import" ? "Aus Excel-Import" : e.quelle === "demo" ? "Demodaten" : "Manuell"}, Version {e.version}, zuletzt {zeitpunktText(e.geaendert)}
        </Fakt>
      </dl>

      <h3 className="np-h3">Prüfungen</h3>
      <Befunde liste={befunde} leer="Keine Befunde zu den festgelegten Regeln. Regeln ohne festgelegte Werte (zum Beispiel Ruhezeiten) sind nicht geprüft." />

      {h ? (
        <section className={h.status === "erfuellt" ? "np-note np-note--rule" : "np-note np-note--rulewarn"}>
          <h3 className="np-note__title">Hausregel für Studierende: {h.status === "erfuellt" ? "erfüllt" : h.status === "nicht_pruefbar" ? "nicht prüfbar" : "nicht bestätigt"}</h3>
          <p>Beim Auftraggeber dürfen Studierende nicht allein arbeiten. Mindestens ein Arzt oder eine Pflegekraft muss im selben Haus sein, nicht zwingend im selben Raum.</p>
          {h.beispiel ? (
            <p>
              <strong>Warum erfüllt:</strong> Im selben Zeitraum ist zum Beispiel {h.beispiel.person.name} ({h.beispiel.ort}, {h.beispiel.zeit}) eingeplant
              {h.beispiel.andererRaum ? ", also in einem anderen Raum desselben Hauses. Das genügt." : "."}
            </p>
          ) : null}
          {h.kollegen.length ? (
            <ul className="np-colleagues">
              {h.kollegen.map((k, i) => (
                <li key={i}>
                  <span className="np-colleagues__name">{k.person.name}</span>
                  {k.ort}, {k.zeit} {k.andererRaum ? "(anderer Raum)" : "(derselbe Raum)"}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <h3 className="np-h3">Dienstanweisungen</h3>
      {anweisungen.length ? (
        <ul className="np-liste">
          {anweisungen.map((a) => (
            <li key={a.id}>
              <strong>{a.ziel_typ === "einsatz" ? "Zu diesem Einsatz" : a.ziel_typ === "person" ? "Zur Person" : a.ziel_typ === "standort" ? "Zum Standort" : "Ans Team"}</strong> (Version {a.version}): {a.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="np-muted">Keine Anweisungen.</p>
      )}
      {darfPlanen ? (
        <form
          className="np-inline-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const r = await ausfuehren("anweisungSpeichern", { ziel_typ: "einsatz", ziel_id: e.id, text: anweisung }, "Anweisung gespeichert.");
            if (r) setAnweisung("");
          }}
        >
          <Feld label="Neue Anweisung zu diesem Einsatz (verbindlich)" breit>
            <input value={anweisung} onChange={(ev) => setAnweisung(ev.target.value)} maxLength={1000} required />
          </Feld>
          <Knopf type="submit">Anweisung speichern</Knopf>
        </form>
      ) : null}

      <h3 className="np-h3">Kommentare und Rückfragen</h3>
      <p className="np-muted">Kommentare sind Kommunikation. Sie ändern weder Anweisung noch Zuordnung.</p>
      {kommentare.length ? (
        <ul className="np-thread">
          {kommentare.map((k) => (
            <li key={k.id}>
              <span className="np-thread__wer">
                {k.autor_name} ({k.autor_rolle}), {zeitpunktText(k.zeit)}
              </span>
              <span>{k.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="np-muted">Noch keine Kommentare.</p>
      )}
      <form
        className="np-inline-form"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const r = await ausfuehren("kommentarHinzufuegen", { einsatz_id: e.id, text: kommentar }, "Kommentar gespeichert.");
          if (r) setKommentar("");
        }}
      >
        <Feld label="Kommentar" breit>
          <input value={kommentar} onChange={(ev) => setKommentar(ev.target.value)} maxLength={1000} required />
        </Feld>
        <Knopf type="submit">Kommentar senden</Knopf>
      </form>

      {darfPlanen ? (
        <div className="np-form__actions np-detail__actions">
          <Knopf art="haupt" onClick={onBearbeiten}>
            Bearbeiten oder verschieben
          </Knopf>
          <Bestaetigen
            text="Zuordnung entfernen"
            frage="Person austragen? Der Bedarf bleibt bestehen."
            onJa={async () => {
              const r = await ausfuehren("einsatzEntfernen", { id: e.id, version: e.version }, "Zuordnung entfernt. Der Bedarf bleibt als „Unbesetzt“ sichtbar.");
              if (r) onEntfernt();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function BedarfDetail({ b, onEinplanen, onEntfernt }: { b: Bedarf; onEinplanen: (v: Partial<Einsatz>) => void; onEntfernt: () => void }) {
  const { plan, konto, ausfuehren } = useApp();
  const [bearbeiten, setBearbeiten] = useState(false);
  if (!plan) return null;
  const ab = abdeckung(plan, b);
  const ersteLuecke = ab.segmente.find((s) => s.status === "luecke");
  const lueckeStart = ersteLuecke ? uhrAusMinuten(ersteLuecke.von) : b.start;
  const lueckeEnde = ersteLuecke ? uhrAusMinuten(ersteLuecke.bis) : b.ende;
  const kand = kandidaten(plan, b, lueckeStart, lueckeEnde);
  const darfPlanen = darf(konto, "dispo");
  if (bearbeiten) return <BedarfFormular alt={b} vorgabe={b} onFertig={() => setBearbeiten(false)} onAbbrechen={() => setBearbeiten(false)} />;
  const vorgabe = (personId: string): Partial<Einsatz> => ({
    person_id: personId,
    bedarf_id: b.id,
    datum: b.datum,
    standort_id: b.standort_id,
    saal_id: b.saal_id,
    taetigkeit: b.rolle === "awr" ? "awr" : "op",
    start: lueckeStart,
    ende: lueckeEnde,
    ende_art: lueckeEnde ? "fest" : "offen_bis_op_ende",
  });
  return (
    <div className="np-detail">
      <dl className="np-facts">
        <Fakt label="Benötigt">
          <strong>
            {b.anzahl} × {ROLLE_TEXT[b.rolle]}
          </strong>
          <span className="np-facts__sub">{rollenBedarf(b.rolle)}</span>
        </Fakt>
        <Fakt label="Abdeckungszeit">{zeitspanne(b.start, b.ende)}</Fakt>
        {b.quali ? <Fakt label="Qualifikation">{b.quali}</Fakt> : null}
        {b.beschreibung ? <Fakt label="Beschreibung">{b.beschreibung}</Fakt> : null}
        <Fakt label="Status">
          {ab.vollBesetzt ? <BesetztChip besetzt /> : ab.unbesetzt > 0 ? <BesetztChip besetzt={false} /> : <Chip ton="info">Besetzung ungeklärt</Chip>}
          <span className="np-facts__sub">
            {ab.zaehlend.length} zählend eingeplant, {ab.unbesetzt} offen. Ein Bedarf ist keine Zuweisung: Er bleibt bestehen, auch wenn niemand eingeteilt ist.
          </span>
        </Fakt>
      </dl>
      {ab.segmente.length ? (
        <>
          <h3 className="np-h3">Abdeckung über die Zeit</h3>
          <ol className="np-segmente">
            {ab.segmente.map((s, i) => (
              <li key={i} className={`np-segment np-segment--${s.status}`}>
                {uhrAusMinuten(s.von)} bis {uhrAusMinuten(s.bis)}: {s.status === "ok" ? "besetzt" : s.status === "ungeklaert" ? "ungeklärt" : `es fehlt ${s.fehlend === 1 ? "eine Person" : `${s.fehlend} Personen`}`}
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <Befunde liste={ab.befunde} />
      {darfPlanen && ab.unbesetzt > 0 ? (
        <>
          <h3 className="np-h3">Besetzungsvorschläge</h3>
          <p className="np-muted">Vorschläge nennen Gründe. Eingeplant wird nur nach Ihrer Bestätigung im Formular.</p>
          <ul className="np-kandidaten">
            {kand.slice(0, 8).map((k) => (
              <li key={k.person.id} className={k.passt ? "" : "np-kandidat--nein"}>
                <div>
                  <strong>{k.person.name}</strong> ({TYP_TEXT[k.person.typ]}) {k.passt ? <Chip ton="ok">möglich</Chip> : <Chip ton="gap">Einwand</Chip>}
                  <ul className="np-kandidat__gruende">
                    {k.gruende.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
                <Knopf art={k.passt ? "haupt" : "leise"} onClick={() => onEinplanen(vorgabe(k.person.id))}>
                  Einplanen …
                </Knopf>
              </li>
            ))}
          </ul>
          <Knopf onClick={() => onEinplanen(vorgabe(""))}>Andere Person einplanen …</Knopf>
        </>
      ) : null}
      {darfPlanen ? (
        <div className="np-form__actions np-detail__actions">
          <Knopf onClick={() => setBearbeiten(true)}>Bedarf ändern (Anzahl, Zeit, Qualifikation)</Knopf>
          <Bestaetigen
            text="Bedarf entfernen"
            frage="Bedarf wirklich entfernen?"
            onJa={async () => {
              const r = await ausfuehren("bedarfEntfernen", { id: b.id }, "Bedarf entfernt.");
              if (r) onEntfernt();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function ProgrammDetail({ p, onFertig }: { p: Programm; onFertig: () => void }) {
  const { plan, konto, ausfuehren } = useApp();
  const [modus, setModus] = useState<"ansehen" | "bearbeiten" | "bedarf">("ansehen");
  const [grund, setGrund] = useState("");
  if (!plan) return null;
  const darfPlanen = darf(konto, "dispo");
  const bd = plan.bedarfe.filter((b) => b.programm_id === p.id);
  if (modus === "bearbeiten") return <ProgrammFormular alt={p} onFertig={() => setModus("ansehen")} onAbbrechen={() => setModus("ansehen")} />;
  if (modus === "bedarf")
    return (
      <BedarfFormular
        alt={null}
        vorgabe={{ programm_id: p.id, datum: p.datum, standort_id: p.standort_id, saal_id: p.saal_id, start: p.op_start ?? "08:00", ende: p.op_ende }}
        onFertig={() => setModus("ansehen")}
        onAbbrechen={() => setModus("ansehen")}
      />
    );
  return (
    <div className="np-detail">
      <dl className="np-facts">
        <Fakt label="Art">{PROGRAMM_ART_TEXT[p.art]}</Fakt>
        <Fakt label="Status">
          <Chip ton={p.status === "bestaetigt" ? "ok" : p.status === "abgesagt" ? "gap" : "info"}>{PROGRAMM_STATUS_TEXT[p.status]}</Chip>
          {p.absage_grund ? <span className="np-facts__sub">{p.absage_grund}</span> : null}
        </Fakt>
        <Fakt label="OP-Zeit (fiktiv)">{zeitspanne(p.op_start, p.op_ende)}</Fakt>
        {p.meldung ? <Fakt label="Meldung">{p.meldung}</Fakt> : null}
        <Fakt label="Bedarfe">
          <ul className="np-liste">
            {bd.map((b) => (
              <li key={b.id}>
                {b.anzahl} × {ROLLE_TEXT[b.rolle]}, {zeitspanne(b.start, b.ende)}
              </li>
            ))}
          </ul>
        </Fakt>
        <Fakt label="Herkunft">{p.quelle === "import" ? "Excel-Import" : p.quelle === "demo" ? "Demodaten" : "Manuell"}, Version {p.version}</Fakt>
      </dl>
      {darfPlanen ? (
        <>
          <div className="np-form__actions">
            <Knopf art="haupt" onClick={() => setModus("bearbeiten")}>
              Programm bearbeiten
            </Knopf>
            <Knopf onClick={() => setModus("bedarf")}>Bedarf hinzufügen</Knopf>
          </div>
          {p.status !== "abgesagt" ? (
            <form
              className="np-inline-form"
              onSubmit={async (ev) => {
                ev.preventDefault();
                const r = await ausfuehren<{ markiert: number }>("programmAbsagen", { id: p.id, version: p.version, grund }, "Programm abgesagt. Zugeordnete Einsätze sind zur Prüfung markiert, nicht gelöscht.");
                if (r) onFertig();
              }}
            >
              <Feld label="Absagen: Grund und Quelle" breit>
                <input value={grund} onChange={(e) => setGrund(e.target.value)} required maxLength={300} placeholder="z. B. Absage durch Standort am 23.11." />
              </Feld>
              <Knopf art="gefahr" type="submit">
                Programm absagen
              </Knopf>
            </form>
          ) : null}
          <Bestaetigen
            text="Programm entfernen"
            frage="Nur möglich, wenn keine Einsätze zugeordnet sind. Entfernen?"
            onJa={async () => {
              const r = await ausfuehren("programmEntfernen", { id: p.id }, "Programm entfernt.");
              if (r) onFertig();
            }}
          />
        </>
      ) : null}
      <p className="np-muted">{datumKurz(p.datum)}</p>
    </div>
  );
}
