// Weitere Ansichten der Disposition: Monat, Programme und Bedarf, Prüfungen, Anweisungen, Tausch, Veröffentlichung, Auswertung.
import { useEffect, useMemo, useState } from "react";
import {
  ANTRAG_ART_TEXT,
  ANTRAG_STATUS_TEXT,
  ENDE_ART_TEXT,
  PROGRAMM_STATUS_TEXT,
  ROLLE_TEXT,
  TAETIGKEIT_TEXT,
  datumKurz,
  datumLang,
  einsatzZeitText,
  intervall,
  monatText,
  monatVerschieben,
  monatVon,
  tageDesMonats,
  tagVerschieben,
  wochentag,
  zeitpunktText,
  zeitspanne,
  type Antrag,
  type Anweisung,
  type Einsatz,
  type Vorlage,
} from "../../lib/np/typen";
import { MODUS_TEXT, NICHT_FESTGELEGT, REGELN, SCHWERE_TEXT, modus, pruefeAntragVorschau, pruefeZeitraum, type Schwere } from "../../lib/np/pruefungen";
import { herunterladen, rpc } from "../../lib/np/api";
import { BedarfFormular, ProgrammFormular } from "./formulare";
import { Befunde, Bestaetigen, Chip, Feld, Karte, Knopf, Laden, Leer, Reiter, SchwereChip, csvZeile, darf, useApp, useToast } from "./ui";
import { IconPfeil } from "../np-icons";

const ortVon = (plan: NonNullable<ReturnType<typeof useApp>["plan"]>, e: { standort_id: string; saal_id: string | null }) => {
  const st = plan.standorte.find((s) => s.id === e.standort_id)?.name ?? "";
  const sa = e.saal_id ? plan.saele.find((s) => s.id === e.saal_id)?.name : null;
  return sa ? `${sa}, ${st}` : st;
};

// ---------- Monatsübersicht ----------

export function MonatAnsicht({ datum, zuTag }: { datum: string; zuTag: (d: string) => void }) {
  const { plan } = useApp();
  const [monat, setMonat] = useState(monatVon(datum));
  const [standort, setStandort] = useState("alle");
  const [person, setPerson] = useState("");
  const tage = tageDesMonats(monat);
  const pr = useMemo(() => (plan ? pruefeZeitraum(plan, tage[0], tage[tage.length - 1]) : null), [plan, monat]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan || !pr) return <Laden />;
  const versatz = (wochentag(tage[0]) + 6) % 7;
  return (
    <div className="np-view">
      <section className="np-controls" aria-label="Monat und Filter">
        <div className="np-datefield">
          <span className="np-label">Monat</span>
          <div className="np-datefield__row">
            <button type="button" className="np-stepper" aria-label="Vorheriger Monat" onClick={() => setMonat(monatVerschieben(monat, -1))}>
              <IconPfeil richtung="links" />
            </button>
            <strong className="np-monat">{monatText(monat)}</strong>
            <button type="button" className="np-stepper" aria-label="Nächster Monat" onClick={() => setMonat(monatVerschieben(monat, 1))}>
              <IconPfeil richtung="rechts" />
            </button>
          </div>
        </div>
        <Feld label="Standort">
          <select value={standort} onChange={(e) => setStandort(e.target.value)}>
            <option value="alle">Alle Standorte</option>
            {plan.standorte.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Feld>
        <Feld label="Person">
          <select value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Alle Personen</option>
            {plan.personen.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Feld>
        {standort !== "alle" || person ? (
          <Knopf
            art="leise"
            onClick={() => {
              setStandort("alle");
              setPerson("");
            }}
          >
            Filter zurücksetzen
          </Knopf>
        ) : null}
      </section>
      <p className="np-muted">
        Leere Tage zeigen „Keine Einträge“. Das heißt nicht, dass alle frei sind. Klick auf einen Tag öffnet die Tagesansicht.
      </p>
      <div className="np-monat-grid" role="grid" aria-label={`Monatsübersicht ${monatText(monat)}`}>
        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((w) => (
          <div key={w} className="np-monat-kopf" role="columnheader">
            {w}
          </div>
        ))}
        {Array.from({ length: versatz }, (_, i) => (
          <div key={`l${i}`} className="np-monat-zelle np-monat-zelle--leer" aria-hidden="true" />
        ))}
        {tage.map((t) => {
          const prog = plan.programme.filter((p) => p.datum === t && (standort === "alle" || p.standort_id === standort));
          const bed = plan.bedarfe.filter((b) => b.datum === t && (standort === "alle" || b.standort_id === standort));
          const es = plan.einsaetze.filter((e) => e.datum === t && (standort === "alle" || e.standort_id === standort) && (!person || e.person_id === person));
          const offen = bed.reduce((n, b) => n + (pr.bedarf.get(b.id)?.unbesetzt ?? 0), 0);
          const bef = [...es.flatMap((e) => pr.einsatz.get(e.id) ?? []), ...(person ? [] : bed.flatMap((b) => pr.bedarf.get(b.id)?.befunde ?? []))];
          const hinweise = bef.filter((b) => b.schwere !== "ungeklaert").length;
          const ungeklaert = bef.filter((b) => b.schwere === "ungeklaert").length;
          const leer = person ? es.length === 0 : prog.length === 0 && bed.length === 0 && es.length === 0;
          return (
            <button key={t} type="button" className={`np-monat-zelle${leer ? " np-monat-zelle--nichts" : ""}`} onClick={() => zuTag(t)} role="gridcell">
              <span className="np-monat-tag">{datumKurz(t)}</span>
              {leer ? (
                <span className="np-muted">Keine Einträge</span>
              ) : person ? (
                es.map((e) => (
                  <span key={e.id} className="np-monat-eintrag">
                    {e.start} {plan.saele.find((s) => s.id === e.saal_id)?.name ?? TAETIGKEIT_TEXT[e.taetigkeit]}
                  </span>
                ))
              ) : (
                <>
                  <span className="np-monat-eintrag">{prog.length} Programme</span>
                  {offen ? <span className="np-monat-eintrag np-gap">{offen} unbesetzt</span> : <span className="np-monat-eintrag np-ok">alle Plätze besetzt</span>}
                  {hinweise ? <span className="np-monat-eintrag np-warn">{hinweise} Hinweise</span> : null}
                  {ungeklaert ? <span className="np-monat-eintrag np-info">{ungeklaert} ungeklärt</span> : null}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Programme, Bedarf und Vorlagen (Woche) ----------

function VorlagenKarte() {
  const { plan, konto, ausfuehren } = useApp();
  const [bearbeite, setBearbeite] = useState<Partial<Vorlage> | null>(null);
  if (!plan) return null;
  const darfPlanen = darf(konto, "dispo");
  return (
    <Karte
      titel="Dienstvorlagen (optional)"
      aktionen={darfPlanen ? <Knopf onClick={() => setBearbeite({ name: "", taetigkeit: "op", start: "07:00", ende: "15:30", ende_art: "fest" })}>Vorlage anlegen</Knopf> : null}
    >
      <p className="np-muted">Vorlagen erzeugen im Einsatzformular nur bearbeitbare Kopien. Eine Änderung oder Löschung einer Vorlage verändert bestehende Dienste nicht.</p>
      {bearbeite ? (
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const r = await ausfuehren("vorlageSpeichern", { vorlage: bearbeite }, "Vorlage gespeichert. Bestehende Dienste bleiben unverändert.");
            if (r) setBearbeite(null);
          }}
        >
          <div className="np-form__row">
            <Feld label="Name">
              <input required value={bearbeite.name ?? ""} onChange={(e) => setBearbeite({ ...bearbeite, name: e.target.value })} maxLength={80} />
            </Feld>
            <Feld label="Tätigkeit">
              <select value={bearbeite.taetigkeit ?? "op"} onChange={(e) => setBearbeite({ ...bearbeite, taetigkeit: e.target.value as Vorlage["taetigkeit"] })}>
                {Object.entries(TAETIGKEIT_TEXT).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </Feld>
            <Feld label="Beginn">
              <input type="time" required value={bearbeite.start ?? "07:00"} onChange={(e) => setBearbeite({ ...bearbeite, start: e.target.value })} />
            </Feld>
            <Feld label="Endart">
              <select value={bearbeite.ende_art ?? "fest"} onChange={(e) => setBearbeite({ ...bearbeite, ende_art: e.target.value as Vorlage["ende_art"] })}>
                {Object.entries(ENDE_ART_TEXT).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </Feld>
            {bearbeite.ende_art === "fest" ? (
              <Feld label="Endzeit">
                <input type="time" required value={bearbeite.ende ?? "15:30"} onChange={(e) => setBearbeite({ ...bearbeite, ende: e.target.value })} />
              </Feld>
            ) : null}
          </div>
          <div className="np-form__actions">
            <Knopf art="haupt" type="submit">
              Speichern
            </Knopf>
            <Knopf art="leise" onClick={() => setBearbeite(null)}>
              Abbrechen
            </Knopf>
          </div>
        </form>
      ) : null}
      {plan.vorlagen.length ? (
        <ul className="np-liste">
          {plan.vorlagen.map((v) => (
            <li key={v.id}>
              <strong>{v.name}</strong>: {TAETIGKEIT_TEXT[v.taetigkeit]}, {zeitspanne(v.start, v.ende)} ({ENDE_ART_TEXT[v.ende_art]}){" "}
              {darfPlanen ? (
                <>
                  <Knopf art="leise" onClick={() => setBearbeite(v)}>
                    Bearbeiten
                  </Knopf>{" "}
                  <Bestaetigen art="leise" text="Entfernen" frage="Vorlage entfernen?" onJa={() => void ausfuehren("vorlageEntfernen", { id: v.id }, "Vorlage entfernt.")} />
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <Leer>Keine Vorlagen.</Leer>
      )}
    </Karte>
  );
}

export function BedarfAnsicht({ datum, zuTag }: { datum: string; zuTag: (d: string) => void }) {
  const { plan, konto } = useApp();
  const [neu, setNeu] = useState<"" | "programm" | "bedarf">("");
  if (!plan) return <Laden />;
  const montag = tagVerschieben(datum, -((wochentag(datum) + 6) % 7));
  const tage = Array.from({ length: 7 }, (_, i) => tagVerschieben(montag, i));
  const pr = pruefeZeitraum(plan, tage[0], tage[6]);
  return (
    <div className="np-view">
      <Karte
        titel={`Programme und Bedarf: Woche ab ${datumLang(montag)}`}
        aktionen={
          darf(konto, "dispo") ? (
            <>
              <Knopf art="haupt" onClick={() => setNeu("programm")}>
                Neues OP-Programm
              </Knopf>
              <Knopf onClick={() => setNeu("bedarf")}>Bedarf ohne Programm (z. B. Aufwachraum)</Knopf>
            </>
          ) : null
        }
      >
        <p className="np-muted">
          OP-Zeit und Bedarf sind getrennt: Ein Bedarf hat Rolle, Anzahl und Abdeckungszeit. Ein kurzfristig gemeldeter Termin (auch für morgen) kann jederzeit erfasst werden. Es gibt keine Eingabesperre wegen Vorlauf.
        </p>
        {neu === "programm" ? <ProgrammFormular alt={null} vorgabe={{ datum }} onFertig={() => setNeu("")} onAbbrechen={() => setNeu("")} /> : null}
        {neu === "bedarf" ? <BedarfFormular alt={null} vorgabe={{ datum, rolle: "awr" }} onFertig={() => setNeu("")} onAbbrechen={() => setNeu("")} /> : null}
      </Karte>
      {tage.map((t) => {
        const prog = plan.programme.filter((p) => p.datum === t);
        const ohne = plan.bedarfe.filter((b) => b.datum === t && !b.programm_id);
        return (
          <Karte key={t} titel={datumLang(t)} aktionen={<Knopf art="leise" onClick={() => zuTag(t)}>Tagesansicht</Knopf>}>
            {!prog.length && !ohne.length ? (
              <Leer>Keine Einträge.</Leer>
            ) : (
              <table className="np-table">
                <thead>
                  <tr>
                    <th>Ort</th>
                    <th>Art und Status</th>
                    <th>OP-Zeit</th>
                    <th>Bedarf und Besetzung</th>
                  </tr>
                </thead>
                <tbody>
                  {prog.map((p) => (
                    <tr key={p.id}>
                      <td>{ortVon(plan, p)}</td>
                      <td>
                        {p.art === "wiederkehrend" ? "Wiederkehrend" : "Einzeltermin"}, <Chip ton={p.status === "bestaetigt" ? "ok" : p.status === "abgesagt" ? "gap" : "info"}>{PROGRAMM_STATUS_TEXT[p.status]}</Chip>
                      </td>
                      <td>{zeitspanne(p.op_start, p.op_ende)}</td>
                      <td>
                        {plan.bedarfe
                          .filter((b) => b.programm_id === p.id)
                          .map((b) => {
                            const a = pr.bedarf.get(b.id);
                            return (
                              <div key={b.id}>
                                {ROLLE_TEXT[b.rolle]}: {b.anzahl - (a?.unbesetzt ?? 0)} von {b.anzahl} besetzt
                              </div>
                            );
                          })}
                      </td>
                    </tr>
                  ))}
                  {ohne.map((b) => {
                    const a = pr.bedarf.get(b.id);
                    return (
                      <tr key={b.id}>
                        <td>{ortVon(plan, b)}</td>
                        <td>Bedarf ohne OP-Programm</td>
                        <td>{zeitspanne(b.start, b.ende)}</td>
                        <td>
                          {ROLLE_TEXT[b.rolle]}: {b.anzahl - (a?.unbesetzt ?? 0)} von {b.anzahl} besetzt
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Karte>
        );
      })}
      <VorlagenKarte />
    </div>
  );
}

// ---------- Prüfungen und Regeln ----------

export function PruefAnsicht({ datum, zuTag }: { datum: string; zuTag: (d: string) => void }) {
  const { plan, konto, ausfuehren } = useApp();
  const [bereich, setBereich] = useState<"woche" | "monat">("woche");
  const [nur, setNur] = useState<Schwere | "">("");
  if (!plan) return <Laden />;
  const montag = tagVerschieben(datum, -((wochentag(datum) + 6) % 7));
  const von = bereich === "woche" ? montag : `${monatVon(datum)}-01`;
  const tage = bereich === "woche" ? Array.from({ length: 7 }, (_, i) => tagVerschieben(montag, i)) : tageDesMonats(monatVon(datum));
  const bis = tage[tage.length - 1];
  const pr = pruefeZeitraum(plan, von, bis);
  const liste = pr.alle.filter((b) => !nur || b.schwere === nur);
  const beschreibe = (zielId: string) => {
    const e = plan.einsaetze.find((x) => x.id === zielId);
    if (e) return `${plan.personen.find((p) => p.id === e.person_id)?.name}, ${ortVon(plan, e)}, ${einsatzZeitText(e)}`;
    const b = plan.bedarfe.find((x) => x.id === zielId);
    if (b) return `${ROLLE_TEXT[b.rolle]}, ${ortVon(plan, b)}`;
    return "";
  };
  return (
    <div className="np-view">
      <Karte titel="Prüfungen">
        <div className="np-form__row">
          <Feld label="Zeitraum">
            <select value={bereich} onChange={(e) => setBereich(e.target.value as "woche" | "monat")}>
              <option value="woche">Woche ab {datumKurz(montag)}</option>
              <option value="monat">{monatText(monatVon(datum))}</option>
            </select>
          </Feld>
          <Feld label="Nur anzeigen">
            <select value={nur} onChange={(e) => setNur(e.target.value as Schwere | "")}>
              <option value="">Alle Befunde</option>
              {(["sperre", "hinweis", "ungeklaert"] as const).map((s) => (
                <option key={s} value={s}>
                  {SCHWERE_TEXT[s]}
                </option>
              ))}
            </select>
          </Feld>
        </div>
        <div className="np-note np-note--open">
          <p className="np-note__title">Nicht geprüft, weil keine Regel festgelegt ist</p>
          <p>{NICHT_FESTGELEGT.join(", ")}. Dafür werden bewusst keine Zahlen erfunden. Deshalb gibt es nie die Aussage „alles geprüft“.</p>
        </div>
        {!liste.length ? (
          <Leer>Keine Befunde zu den festgelegten Regeln in diesem Zeitraum.</Leer>
        ) : (
          tage.map((t) => {
            const amTag = liste.filter((b) => b.datum === t);
            if (!amTag.length) return null;
            return (
              <div key={t} className="np-pruef-tag">
                <h3 className="np-h3">
                  {datumLang(t)}{" "}
                  <Knopf art="leise" onClick={() => zuTag(t)}>
                    Zum Tag
                  </Knopf>
                </h3>
                <ul className="np-befunde">
                  {amTag.map((b, i) => (
                    <li key={i} className={`np-befund np-befund--${b.schwere}`}>
                      <SchwereChip s={b.schwere} />
                      <span>
                        <strong>{beschreibe(b.ziel_id)}:</strong> {b.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </Karte>
      <Karte titel="Regeln festlegen">
        <p className="np-muted">
          Für jede Regel legt die Disposition fest, ob sie sperrt, nur hinweist oder aus ist. Technisch ungültige Daten (zum Beispiel Ende vor Beginn) sind immer gesperrt. Wer begründet abweichen darf, ist noch offen.
        </p>
        <table className="np-table">
          <thead>
            <tr>
              <th>Regel</th>
              <th>Erklärung</th>
              <th>Modus</th>
            </tr>
          </thead>
          <tbody>
            {REGELN.map((r) => (
              <tr key={r.code}>
                <td>{r.titel}</td>
                <td>{r.erklaerung}</td>
                <td>
                  {darf(konto, "dispo") ? (
                    <select aria-label={`Modus ${r.titel}`} value={modus(plan, r.code)} onChange={(e) => void ausfuehren("regelSetzen", { code: r.code, modus: e.target.value }, `Regel „${r.titel}“ festgelegt.`)}>
                      {r.modi.map((m) => (
                        <option key={m} value={m}>
                          {MODUS_TEXT[m]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    MODUS_TEXT[modus(plan, r.code)]
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Karte>
    </div>
  );
}

// ---------- Anweisungen ----------

export function AnweisungenAnsicht({ datum }: { datum: string }) {
  const { plan, ausfuehren } = useApp();
  const [zielTyp, setZielTyp] = useState<Anweisung["ziel_typ"]>("team");
  const [zielId, setZielId] = useState("");
  const [tag, setTag] = useState(datum);
  const [text, setText] = useState("");
  const [bearbeite, setBearbeite] = useState<{ id: string; text: string } | null>(null);
  if (!plan) return <Laden />;
  const zielText = (a: Anweisung) => {
    if (a.ziel_typ === "team") return "Ganzes Team";
    if (a.ziel_typ === "person") return `Person: ${plan.personen.find((p) => p.id === a.ziel_id)?.name ?? a.ziel_id}`;
    if (a.ziel_typ === "standort") return `Standort: ${plan.standorte.find((s) => s.id === a.ziel_id)?.name ?? a.ziel_id}`;
    const e = plan.einsaetze.find((x) => x.id === a.ziel_id);
    return e ? `Einsatz: ${plan.personen.find((p) => p.id === e.person_id)?.name}, ${datumKurz(e.datum)}, ${ortVon(plan, e)}` : "Einsatz (nicht mehr vorhanden)";
  };
  return (
    <div className="np-view">
      <Karte titel="Neue Dienstanweisung">
        <p className="np-muted">Anweisungen sind verbindlich und gehen an genau ein Ziel. Jede Änderung erzeugt eine neue Version, die neu bestätigt werden muss.</p>
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const r = await ausfuehren("anweisungSpeichern", { ziel_typ: zielTyp, ziel_id: zielId, text }, "Anweisung gespeichert. Empfänger wurden benachrichtigt.");
            if (r) setText("");
          }}
        >
          <div className="np-form__row">
            <Feld label="Ziel">
              <select
                value={zielTyp}
                onChange={(e) => {
                  setZielTyp(e.target.value as Anweisung["ziel_typ"]);
                  setZielId("");
                }}
              >
                <option value="team">Ganzes Team</option>
                <option value="person">Eine Person</option>
                <option value="standort">Ein Standort</option>
                <option value="einsatz">Ein Einsatz</option>
              </select>
            </Feld>
            {zielTyp === "person" ? (
              <Feld label="Person">
                <select required value={zielId} onChange={(e) => setZielId(e.target.value)}>
                  <option value="">Bitte wählen</option>
                  {plan.personen.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Feld>
            ) : null}
            {zielTyp === "standort" ? (
              <Feld label="Standort">
                <select required value={zielId} onChange={(e) => setZielId(e.target.value)}>
                  <option value="">Bitte wählen</option>
                  {plan.standorte.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Feld>
            ) : null}
            {zielTyp === "einsatz" ? (
              <>
                <Feld label="Tag">
                  <input type="date" value={tag} onChange={(e) => setTag(e.target.value)} />
                </Feld>
                <Feld label="Einsatz">
                  <select required value={zielId} onChange={(e) => setZielId(e.target.value)}>
                    <option value="">Bitte wählen</option>
                    {plan.einsaetze
                      .filter((e) => e.datum === tag)
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {plan.personen.find((p) => p.id === e.person_id)?.name}, {ortVon(plan, e)}, {e.start}
                        </option>
                      ))}
                  </select>
                </Feld>
              </>
            ) : null}
          </div>
          <Feld label="Text der Anweisung" breit>
            <textarea required value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} />
          </Feld>
          <div className="np-form__actions">
            <Knopf art="haupt" type="submit">
              Anweisung speichern
            </Knopf>
          </div>
        </form>
      </Karte>
      <Karte titel="Bestehende Anweisungen">
        {!plan.anweisungen.length ? (
          <Leer>Keine Anweisungen.</Leer>
        ) : (
          <ul className="np-karten-liste">
            {plan.anweisungen.map((a) => (
              <li key={a.id} className={a.aktiv ? "" : "np-inaktiv"}>
                <p>
                  <strong>{zielText(a)}</strong> · Version {a.version} · {a.autor_name} · {zeitpunktText(a.geaendert)}{" "}
                  <Chip ton="info">{a.bestaetigt_anzahl ?? 0} Lesebestätigungen (Version {a.version})</Chip>{" "}
                  {a.aktiv ? null : <Chip ton="neutral">beendet</Chip>}
                </p>
                {bearbeite?.id === a.id ? (
                  <form
                    className="np-inline-form"
                    onSubmit={async (ev) => {
                      ev.preventDefault();
                      const r = await ausfuehren("anweisungSpeichern", { id: a.id, ziel_typ: a.ziel_typ, ziel_id: a.ziel_id, text: bearbeite.text }, `Version ${a.version + 1} gespeichert. Sie muss neu bestätigt werden.`);
                      if (r) setBearbeite(null);
                    }}
                  >
                    <Feld label="Neuer Text" breit>
                      <textarea value={bearbeite.text} onChange={(e) => setBearbeite({ id: a.id, text: e.target.value })} rows={3} maxLength={1000} />
                    </Feld>
                    <Knopf art="haupt" type="submit">
                      Als neue Version speichern
                    </Knopf>
                    <Knopf art="leise" onClick={() => setBearbeite(null)}>
                      Abbrechen
                    </Knopf>
                  </form>
                ) : (
                  <>
                    <p>{a.text}</p>
                    {a.aktiv ? (
                      <div className="np-form__actions">
                        <Knopf onClick={() => setBearbeite({ id: a.id, text: a.text })}>Ändern</Knopf>
                        <Bestaetigen text="Beenden" frage="Anweisung beenden?" onJa={() => void ausfuehren("anweisungDeaktivieren", { id: a.id }, "Anweisung beendet.")} />
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Karte>
    </div>
  );
}

// ---------- Tausch und Börse (Disposition) ----------

function EinsatzZeile({ e }: { e: Einsatz | undefined }) {
  const { plan } = useApp();
  if (!plan || !e) return <span className="np-muted">Dienst nicht mehr vorhanden</span>;
  return (
    <span>
      {datumKurz(e.datum)}, {ortVon(plan, e)}, {einsatzZeitText(e)} (Version {e.version})
    </span>
  );
}

export function TauschAnsicht() {
  const { plan, konto, ausfuehren } = useApp();
  const [texte, setTexte] = useState<Record<string, string>>({});
  const [zeiten, setZeiten] = useState<Record<string, { start: string; ende: string }>>({});
  if (!plan) return <Laden />;
  const name = (id: string | null) => plan.personen.find((p) => p.id === id)?.name ?? "offen";
  const offen = plan.antraege.filter((a) => ["angeboten", "beantragt", "zur_freigabe"].includes(a.status));
  const erledigt = plan.antraege.filter((a) => !offen.includes(a));
  const zeile = (a: Antrag) => {
    const ea = plan.einsaetze.find((e) => e.id === a.einsatz_a);
    const eb = plan.einsaetze.find((e) => e.id === a.einsatz_b);
    const bd = plan.bedarfe.find((b) => b.id === a.bedarf_id);
    const veraltet = (a.einsatz_a && (!ea || ea.version !== a.version_a)) || (a.einsatz_b && (!eb || eb.version !== a.version_b));
    const z = zeiten[a.id] ?? { start: bd?.start ?? "07:30", ende: bd?.ende ?? "" };
    const vorschau = offen.includes(a) ? pruefeAntragVorschau(plan, a, a.art === "boerse" ? z : undefined) : null;
    return (
      <li key={a.id}>
        <p>
          <strong>{ANTRAG_ART_TEXT[a.art]}</strong> · <Chip ton={a.status === "genehmigt" ? "ok" : a.status === "zur_freigabe" ? "warn" : a.status === "abgelehnt" || a.status === "ungueltig" ? "gap" : "info"}>{ANTRAG_STATUS_TEXT[a.status]}</Chip>
          {veraltet && offen.includes(a) ? <Chip ton="gap">Plan geändert, erneut prüfen</Chip> : null}
        </p>
        {a.art !== "boerse" ? (
          <p>
            Angeboten von <strong>{name(a.anbieter_id)}</strong>: <EinsatzZeile e={ea} />
          </p>
        ) : (
          <p>
            Offener Platz: {bd ? `${ROLLE_TEXT[bd.rolle]}, ${ortVon(plan, bd)}, ${datumKurz(bd.datum)}, ${zeitspanne(bd.start, bd.ende)}` : "nicht mehr vorhanden"}
          </p>
        )}
        {a.interessent_id ? (
          <p>
            {a.art === "boerse" ? "Bewerbung von" : "Interessiert"}: <strong>{name(a.interessent_id)}</strong>
            {a.art === "tausch" ? (
              <>
                , Gegendienst: <EinsatzZeile e={eb} />
              </>
            ) : null}
          </p>
        ) : null}
        <p className="np-muted">
          Zustimmung: Anbieter {a.zust_anbieter ? "ja" : "offen"}, Interessent {a.zust_interessent ? "ja" : "offen"}. Bis zur Genehmigung gilt der bisherige Plan.
        </p>
        {a.entscheidung ? <p className="np-muted">Entscheidung: {a.entscheidung}</p> : null}
        {a.status === "zur_freigabe" && vorschau ? (
          vorschau.veraltet ? (
            <p className="np-gap">
              <strong>Konfliktprüfung vor Freigabe:</strong> {vorschau.grund} Keine blinde Freigabe möglich.
            </p>
          ) : vorschau.befunde.length ? (
            <div>
              <p className="np-muted">
                <strong>Konfliktprüfung nach Durchführung:</strong>
              </p>
              <Befunde liste={vorschau.befunde} />
            </div>
          ) : (
            <p className="np-ok">
              <strong>Konfliktprüfung nach Durchführung:</strong> Keine Befunde zu den festgelegten Regeln.
            </p>
          )
        ) : null}
        {a.status === "zur_freigabe" && darf(konto, "dispo") ? (
          <div className="np-inline-form">
            {a.art === "boerse" ? (
              <div className="np-form__row">
                <Feld label="Dienstbeginn">
                  <input type="time" value={z.start} onChange={(e) => setZeiten({ ...zeiten, [a.id]: { ...z, start: e.target.value } })} />
                </Feld>
                <Feld label="Dienstende (leer = offen)">
                  <input type="time" value={z.ende} onChange={(e) => setZeiten({ ...zeiten, [a.id]: { ...z, ende: e.target.value } })} />
                </Feld>
              </div>
            ) : null}
            <Feld label="Begründung (optional)" breit>
              <input value={texte[a.id] ?? ""} onChange={(e) => setTexte({ ...texte, [a.id]: e.target.value })} maxLength={300} />
            </Feld>
            <div className="np-form__actions">
              <Knopf
                art="haupt"
                onClick={() =>
                  void ausfuehren(
                    "antragEntscheiden",
                    { id: a.id, genehmigen: true, text: texte[a.id] ?? "", start: z.start, ende: z.ende || undefined, ende_art: z.ende ? "fest" : "offen_bis_op_ende" },
                    "Genehmigt. Beide Dienste wurden gemeinsam geändert. Sichtbar für Mitarbeitende nach der nächsten Veröffentlichung.",
                  )
                }
              >
                Prüfen und genehmigen
              </Knopf>
              <Knopf art="gefahr" onClick={() => void ausfuehren("antragEntscheiden", { id: a.id, genehmigen: false, text: texte[a.id] ?? "" }, "Abgelehnt. Der bisherige Plan bleibt.")}>
                Ablehnen
              </Knopf>
            </div>
          </div>
        ) : null}
      </li>
    );
  };
  return (
    <div className="np-view">
      <Karte titel="Funktionen für Mitarbeitende">
        <p className="np-muted">Diensttausch mit Genehmigung ist bestätigt. Übernahme ohne Gegendienst und Bewerbung auf offene Plätze sind Vorschläge und deshalb zunächst ausgeschaltet.</p>
        {(["tausch", "uebernahme", "boerse", "lesebestaetigung"] as const).map((f) => (
          <label key={f} className="np-check">
            <input
              type="checkbox"
              checked={!!plan.funktionen[f]}
              disabled={!darf(konto, "freigabe", "admin")}
              onChange={(e) => void ausfuehren("funktionSetzen", { schluessel: f, an: e.target.checked }, "Funktion geändert.")}
            />
            {f === "tausch" ? "Diensttausch" : f === "uebernahme" ? "Übernahme ohne Gegendienst" : f === "boerse" ? "Bewerbung auf offene Plätze (Dienstbörse)" : "Lesebestätigung für Anweisungen"}
          </label>
        ))}
      </Karte>
      <Karte titel={`Offene Vorgänge (${offen.length})`}>{offen.length ? <ul className="np-karten-liste">{offen.map(zeile)}</ul> : <Leer>Keine offenen Vorgänge.</Leer>}</Karte>
      <Karte titel="Abgeschlossene Vorgänge">{erledigt.length ? <ul className="np-karten-liste">{erledigt.map(zeile)}</ul> : <Leer>Noch keine.</Leer>}</Karte>
    </div>
  );
}

// ---------- Veröffentlichung, Versionen, Verlauf, Export ----------

interface VersionInfo {
  id: string;
  nummer: number;
  zeit: string;
  autor_name: string;
  notiz: string;
  einsaetze: number;
  programme: number;
}
interface ProtokollEintrag {
  id: number;
  zeit: string;
  konto_name: string;
  aktion: string;
  objekt: string;
  objekt_id: string | null;
  details: string;
}

export function VeroeffentlichungAnsicht({ datum }: { datum: string }) {
  const { plan, konto, ausfuehren } = useApp();
  const [versionen, setVersionen] = useState<VersionInfo[]>([]);
  const [protokoll, setProtokoll] = useState<ProtokollEintrag[]>([]);
  const [notiz, setNotiz] = useState("");
  const laden = async () => {
    try {
      setVersionen(await rpc<VersionInfo[]>("versionen"));
      setProtokoll(await rpc<ProtokollEintrag[]>("protokollListe", { limit: 150 }));
    } catch {
      /* Anzeige bleibt leer */
    }
  };
  useEffect(() => {
    void laden();
  }, [plan]);
  if (!plan) return <Laden />;
  const monat = monatVon(datum);
  const csv = () => {
    const kopf = csvZeile(["Datum", "Standort", "Saal", "Person", "Tätigkeit", "Beginn", "Ende", "Endart", "Status", "Bedarf"]);
    const zeilen = plan.einsaetze
      .filter((e) => monatVon(e.datum) === monat)
      .map((e) =>
        csvZeile([
          e.datum,
          plan.standorte.find((s) => s.id === e.standort_id)?.name,
          plan.saele.find((s) => s.id === e.saal_id)?.name,
          plan.personen.find((p) => p.id === e.person_id)?.name,
          TAETIGKEIT_TEXT[e.taetigkeit],
          e.start,
          e.ende ?? "offen",
          e.ende_art,
          e.status,
          plan.bedarfe.find((b) => b.id === e.bedarf_id)?.rolle ?? "ohne",
        ]),
      );
    herunterladen(`NaPraM-Demo-Entwurf-${monat}.csv`, `\uFEFF${["# Entwurf, nicht veröffentlicht. Nur Fantasiedaten.", kopf, ...zeilen].join("\n")}`, "text/csv;charset=utf-8");
  };
  return (
    <div className="np-view">
      <Karte titel="Veröffentlichen">
        <p>
          Mitarbeitende sehen nur den zuletzt veröffentlichten Stand.{" "}
          {plan.letzteVersion ? (
            <>
              Aktuell veröffentlicht: <strong>Version {plan.letzteVersion.nummer}</strong> vom {zeitpunktText(plan.letzteVersion.zeit)} ({plan.letzteVersion.autor_name}).
            </>
          ) : (
            "Noch nichts veröffentlicht."
          )}
        </p>
        <p>
          Änderungen im Entwurf seit der letzten Veröffentlichung: <strong>{plan.aenderungenSeitVersion}</strong>
        </p>
        {darf(konto, "freigabe") ? (
          <form
            className="np-inline-form"
            onSubmit={async (ev) => {
              ev.preventDefault();
              const r = await ausfuehren<{ nummer: number; benachrichtigt: number }>("veroeffentlichen", { notiz }, "Plan veröffentlicht.");
              if (r) {
                setNotiz("");
                void laden();
              }
            }}
          >
            <Feld label="Notiz zur Veröffentlichung (optional)" breit>
              <input value={notiz} onChange={(e) => setNotiz(e.target.value)} maxLength={300} />
            </Feld>
            <Knopf art="haupt" type="submit">
              Entwurf als neue Version veröffentlichen
            </Knopf>
          </form>
        ) : (
          <p className="np-muted">Für das Veröffentlichen fehlt diesem Konto das Recht.</p>
        )}
        <p className="np-muted">Wer veröffentlichen darf und wie nachträgliche Änderungen behandelt werden, ist fachlich noch offen. In der Demo dürfen beide Dispositionskonten veröffentlichen.</p>
      </Karte>
      <Karte titel="Export und Druck">
        <div className="np-form__actions">
          <Knopf onClick={csv}>Entwurf {monatText(monat)} als CSV</Knopf>
          <Knopf art="leise" onClick={() => window.print()}>
            Aktuelle Seite drucken
          </Knopf>
        </div>
        <p className="np-muted">Der Export enthält nur Plandaten, keine Abwesenheitsgründe. Er ist als Entwurf gekennzeichnet.</p>
      </Karte>
      <Karte titel="Versionen">
        {versionen.length ? (
          <table className="np-table">
            <thead>
              <tr>
                <th>Version</th>
                <th>Zeitpunkt</th>
                <th>Von</th>
                <th>Umfang</th>
                <th>Notiz</th>
              </tr>
            </thead>
            <tbody>
              {versionen.map((v) => (
                <tr key={v.id}>
                  <td>{v.nummer}</td>
                  <td>{zeitpunktText(v.zeit)}</td>
                  <td>{v.autor_name}</td>
                  <td>
                    {v.einsaetze} Einsätze, {v.programme} Programme
                  </td>
                  <td>{v.notiz}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Laden />
        )}
      </Karte>
      <Karte titel="Änderungsverlauf">
        <ul className="np-protokoll">
          {protokoll.map((p) => (
            <li key={p.id}>
              <span className="np-muted">{zeitpunktText(p.zeit)}</span> <strong>{p.aktion}</strong> ({p.objekt}) · {p.konto_name}
              {p.details ? ` · ${p.details}` : ""}
            </li>
          ))}
        </ul>
      </Karte>
    </div>
  );
}

// ---------- Auswertung ----------

export function AuswertungAnsicht({ datum }: { datum: string }) {
  const { plan } = useApp();
  const toast = useToast();
  const [monat, setMonat] = useState(monatVon(datum));
  if (!plan) return <Laden />;
  const tage = tageDesMonats(monat);
  const pr = pruefeZeitraum(plan, tage[0], tage[tage.length - 1]);
  const es = plan.einsaetze.filter((e) => monatVon(e.datum) === monat);
  const zeilen = plan.personen.map((p) => {
    const eigene = es.filter((e) => e.person_id === p.id);
    let minuten = 0;
    let offen = 0;
    for (const e of eigene) {
      const iv = intervall(e);
      if (iv.bis === null) offen++;
      else minuten += iv.bis - iv.von;
    }
    const wo = eigene.filter((e) => [0, 6].includes(wochentag(e.datum))).length;
    const w = plan.wuensche.filter((x) => x.person_id === p.id && monatVon(x.datum) === monat);
    return {
      p,
      anzahl: eigene.length,
      stunden: minuten / 60,
      offen,
      wochenende: wo,
      wuensche: `${w.filter((x) => x.status === "genehmigt").length} genehmigt, ${w.filter((x) => x.status === "abgelehnt").length} abgelehnt, ${w.filter((x) => x.status === "offen").length} offen`,
    };
  });
  const standorte = plan.standorte.map((s) => {
    const bd = plan.bedarfe.filter((b) => b.standort_id === s.id && monatVon(b.datum) === monat);
    const plaetze = bd.reduce((n, b) => n + b.anzahl, 0);
    const unbes = bd.reduce((n, b) => n + (pr.bedarf.get(b.id)?.unbesetzt ?? 0), 0);
    return { s, plaetze, unbes, programme: plan.programme.filter((p) => p.standort_id === s.id && monatVon(p.datum) === monat).length };
  });
  const csv = () => {
    herunterladen(
      `NaPraM-Demo-Auswertung-${monat}.csv`,
      `\uFEFF${[
        "# Zeitraum: " + monatText(monat) + ". Stunden nur aus Einsätzen mit festem Ende. Fantasiedaten.",
        csvZeile(["Person", "Einsätze", "Geplante Stunden (feste Enden)", "Einsätze mit offenem Ende", "Wochenendeinsätze", "Wünsche"]),
        ...zeilen.map((z) => csvZeile([z.p.name, z.anzahl, z.stunden.toFixed(2), z.offen, z.wochenende, z.wuensche])),
      ].join("\n")}`,
      "text/csv;charset=utf-8",
    );
    toast("ok", "Auswertung als CSV erstellt.");
  };
  return (
    <div className="np-view">
      <Karte
        titel={`Auswertung ${monatText(monat)}`}
        aktionen={
          <>
            <Knopf art="leise" onClick={() => setMonat(monatVerschieben(monat, -1))}>
              Vorheriger Monat
            </Knopf>
            <Knopf art="leise" onClick={() => setMonat(monatVerschieben(monat, 1))}>
              Nächster Monat
            </Knopf>
            <Knopf onClick={csv}>Als CSV</Knopf>
          </>
        }
      >
        <p className="np-muted">
          Zeitraum: {monatText(monat)}, Entwurfsstand. Geplante Stunden zählen nur Einsätze mit festem Ende. Einsätze mit offenem Ende werden getrennt gezählt und nicht als null gewertet. Eine Fairness-Kennzahl wird nicht berechnet, weil Vergleichsgruppe und Maßstab nicht festgelegt sind.
        </p>
        <table className="np-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Einsätze</th>
              <th>Geplante Stunden</th>
              <th>Offenes Ende</th>
              <th>Wochenende</th>
              <th>Wünsche</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.p.id}>
                <td>{z.p.name}</td>
                <td>{z.anzahl}</td>
                <td>{z.stunden.toFixed(1)}</td>
                <td>{z.offen}</td>
                <td>{z.wochenende}</td>
                <td>{z.wuensche}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Karte>
      <Karte titel="Bedarf je Standort">
        <table className="np-table">
          <thead>
            <tr>
              <th>Standort</th>
              <th>Programme</th>
              <th>Bedarfsplätze</th>
              <th>Davon unbesetzt</th>
            </tr>
          </thead>
          <tbody>
            {standorte.map((z) => (
              <tr key={z.s.id}>
                <td>{z.s.name}</td>
                <td>{z.programme}</td>
                <td>{z.plaetze}</td>
                <td>{z.unbes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Karte>
      <Karte titel="Nicht enthalten">
        <p>
          Prognosen, KI-Planung und automatische Besetzung sind nicht gebaut: Dafür fehlen eine verlässliche Datenbasis und bestätigte Regeln. Besetzungsvorschläge mit Gründen gibt es in der Tagesansicht beim unbesetzten Platz; eingeplant wird immer manuell.
        </p>
        <Befunde liste={[]} />
      </Karte>
    </div>
  );
}
