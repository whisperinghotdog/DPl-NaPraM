// Zeitprüfung: geplant, gestempelt (roh) und freigegeben getrennt. Korrekturen entscheiden. Zeitkonto ohne erfundenen Saldo.
import { useEffect, useState } from "react";
import { berlin, datumKurz, einsatzZeitText, intervall, minuten, monatText, monatVerschieben, monatVon, zeitpunktText, type Einsatz, type Person } from "../../lib/np/typen";
import { dauerText, schichten, STEMPEL_TEXT, type StempelEreignis } from "../../lib/np/zeit";
import { fehlerText, rpc } from "../../lib/np/api";
import { Chip, Feld, Karte, Knopf, Laden, Leer, useApp, useToast } from "./ui";

export interface Korrektur {
  id: string;
  art: "korrektur" | "freigabe";
  person_id: string;
  datum: string;
  start: string | null;
  ende: string | null;
  pause_min: number | null;
  grund: string;
  status: "beantragt" | "genehmigt" | "abgelehnt";
  entscheider_name: string | null;
  entscheidung: string;
  version: number;
  erstellt: string;
}

interface Uebersicht {
  ereignisse: StempelEreignis[];
  korrekturen: Korrektur[];
  personen: Person[];
  geplant: Einsatz[];
  eigenePerson: string | null;
}

export function freigegebenFuer(korr: Korrektur[], person: string, datum: string): Korrektur | null {
  return korr.filter((k) => k.person_id === person && k.datum === datum && k.status === "genehmigt").sort((a, b) => b.version - a.version)[0] ?? null;
}
export function freigabeMinuten(k: Korrektur | null): number | null {
  if (!k || !k.start || !k.ende) return null;
  const startMin = minuten(k.start);
  const endeMin = minuten(k.ende) <= startMin ? minuten(k.ende) + 1440 : minuten(k.ende);
  return endeMin - startMin - (k.pause_min ?? 0);
}
export function korrekturEndeText(k: Pick<Korrektur, "start" | "ende">): string {
  if (!k.ende) return "offen";
  return k.start && k.ende <= k.start ? `${k.ende} (+1 Tag)` : k.ende;
}

export function ZeitAnsicht() {
  const { ausfuehren } = useApp();
  const toast = useToast();
  const [daten, setDaten] = useState<Uebersicht | null>(null);
  const [monat, setMonat] = useState("2026-11");
  const [person, setPerson] = useState("");
  const [texte, setTexte] = useState<Record<string, string>>({});
  const laden = async () => {
    try {
      setDaten(await rpc<Uebersicht>("zeitenUebersicht"));
    } catch (e) {
      toast("fehler", fehlerText(e).text);
    }
  };
  useEffect(() => {
    void laden();
  }, []);
  if (!daten) return <Laden />;
  const offene = daten.korrekturen.filter((k) => k.status === "beantragt");
  const name = (id: string) => daten.personen.find((p) => p.id === id)?.name ?? id;
  const personen = daten.personen.filter((p) => !person || p.id === person);

  const entscheiden = async (id: string, genehmigen: boolean) => {
    const r = await ausfuehren("zeitEntscheiden", { id, genehmigen, entscheidung: texte[id] ?? "" }, genehmigen ? "Korrektur genehmigt. Das Original bleibt erhalten." : "Korrektur abgelehnt.");
    if (r) void laden();
  };

  return (
    <div className="np-view">
      <Karte titel={`Offene Korrekturanträge (${offene.length})`}>
        <p className="np-muted">Geplante, gestempelte und freigegebene Zeit bleiben getrennt. Eine Freigabe überschreibt keine Rohbuchung. Eigene Zeiten dürfen nicht selbst freigegeben werden.</p>
        {offene.length ? (
          <ul className="np-karten-liste">
            {offene.map((k) => (
              <li key={k.id}>
                <p>
                  <strong>{name(k.person_id)}</strong> · {datumKurz(k.datum)} · beantragt {k.start} bis {korrekturEndeText(k)}, Pause {k.pause_min ?? "nicht angegeben"} Min.
                </p>
                <p>Grund: {k.grund}</p>
                {k.person_id === daten.eigenePerson ? (
                  <p className="np-muted">Eigener Antrag: Entscheidung durch jemand anderen.</p>
                ) : (
                  <div className="np-inline-form">
                    <Feld label="Bemerkung (optional)" breit>
                      <input value={texte[k.id] ?? ""} onChange={(e) => setTexte({ ...texte, [k.id]: e.target.value })} maxLength={300} />
                    </Feld>
                    <div className="np-form__actions">
                      <Knopf art="haupt" onClick={() => void entscheiden(k.id, true)}>
                        Genehmigen
                      </Knopf>
                      <Knopf onClick={() => void entscheiden(k.id, false)}>Ablehnen</Knopf>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Leer>Keine offenen Anträge.</Leer>
        )}
      </Karte>

      <Karte
        titel={`Arbeitszeiten ${monatText(monat)}`}
        aktionen={
          <>
            <Knopf art="leise" onClick={() => setMonat(monatVerschieben(monat, -1))}>
              Vorheriger Monat
            </Knopf>
            <Knopf art="leise" onClick={() => setMonat(monatVerschieben(monat, 1))}>
              Nächster Monat
            </Knopf>
          </>
        }
      >
        <Feld label="Person">
          <select value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Alle Personen</option>
            {daten.personen.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Feld>
        {personen.map((p) => {
          const sch = schichten(daten.ereignisse.filter((e) => e.person_id === p.id)).filter((s) => monatVon(s.tag) === monat);
          const tage = Array.from(
            new Set([
              ...daten.geplant.filter((e) => e.person_id === p.id && monatVon(e.datum) === monat).map((e) => e.datum),
              ...sch.map((s) => s.tag),
              ...daten.korrekturen.filter((k) => k.person_id === p.id && monatVon(k.datum) === monat).map((k) => k.datum),
            ]),
          ).sort();
          let planMin = 0;
          let planOffen = 0;
          let freiMin = 0;
          let unvollstaendig = 0;
          for (const t of tage) {
            for (const e of daten.geplant.filter((x) => x.person_id === p.id && x.datum === t)) {
              const iv = intervall(e);
              if (iv.bis === null) planOffen++;
              else planMin += iv.bis - iv.von;
            }
            const fm = freigabeMinuten(freigegebenFuer(daten.korrekturen, p.id, t));
            if (fm !== null) freiMin += fm;
            if (sch.some((s) => s.tag === t && !s.vollstaendig)) unvollstaendig++;
          }
          if (!tage.length) return null;
          return (
            <section key={p.id} className="np-zeit-person">
              <h3 className="np-h3">{p.name}</h3>
              <div className="np-table-wrap">
                <table className="np-table">
                  <thead>
                    <tr>
                      <th>Tag</th>
                      <th>Geplant (veröffentlicht)</th>
                      <th>Gestempelt (roh)</th>
                      <th>Freigegeben</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {tage.map((t) => {
                      const plan = daten.geplant.filter((e) => e.person_id === p.id && e.datum === t);
                      const s = sch.filter((x) => x.tag === t);
                      const f = freigegebenFuer(daten.korrekturen, p.id, t);
                      const offeneKorr = daten.korrekturen.some((k) => k.person_id === p.id && k.datum === t && k.status === "beantragt");
                      const voll = s.length === 1 && s[0].vollstaendig && s[0].aus ? s[0] : null;
                      return (
                        <tr key={t}>
                          <td>{datumKurz(t)}</td>
                          <td>{plan.length ? plan.map((e) => <div key={e.id}>{einsatzZeitText(e)}</div>) : "Kein Dienst geplant"}</td>
                          <td>
                            {s.length
                              ? s.map((x, i) => (
                                  <div key={i}>
                                    {berlin(x.ein).uhr} bis {x.aus ? `${berlin(x.aus).uhr}${berlin(x.aus).datum > berlin(x.ein).datum ? " (+1 Tag)" : ""}` : "fehlt"}, Pause {x.pauseMin} Min., {dauerText(x.arbeitMin)}
                                    {x.hinweise.map((h, j) => (
                                      <span key={j} className="np-facts__sub np-gap">
                                        {h}
                                      </span>
                                    ))}
                                  </div>
                                ))
                              : "Keine Buchung"}
                          </td>
                          <td>
                            {f ? (
                              <>
                                {f.start} bis {korrekturEndeText(f)}, Pause {f.pause_min ?? 0} Min. <Chip ton="ok">Version {f.version}</Chip>
                                <span className="np-facts__sub">
                                  {f.art === "korrektur" ? "Aus genehmigter Korrektur" : "Rohzeit freigegeben"}, {f.entscheider_name}
                                </span>
                                {offeneKorr ? <Chip ton="warn">Neue Korrektur offen (neue Freigabe nötig)</Chip> : null}
                              </>
                            ) : offeneKorr ? (
                              <Chip ton="warn">Korrektur beantragt (Freigabe offen)</Chip>
                            ) : (
                              <Chip ton="info">Nicht freigegeben</Chip>
                            )}
                          </td>
                          <td>
                            {voll && p.id !== daten.eigenePerson && !f && !offeneKorr ? (
                              <Knopf
                                onClick={async () => {
                                  const folgetag = berlin(voll.aus as string).datum > berlin(voll.ein).datum;
                                  const r = await ausfuehren(
                                    "zeitEntscheiden",
                                    { art: "freigabe", person_id: p.id, datum: t, start: berlin(voll.ein).uhr, ende: berlin(voll.aus as string).uhr, pause_min: voll.pauseMin, folgetag },
                                    "Rohzeit freigegeben.",
                                  );
                                  if (r) void laden();
                                }}
                              >
                                Rohzeit freigeben
                              </Knopf>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="np-zeitkonto">
                <strong>Zeitkonto {monatText(monat)}:</strong> geplant {dauerText(planMin)} (dazu {planOffen} Dienste mit offenem Ende, nicht als null gezählt), freigegeben {dauerText(freiMin)}, {unvollstaendig} unvollständige Tage.{" "}
                <strong>Saldo: nicht berechnet</strong>, weil Soll-, Pausen-, Rundungs- und Ausgleichsregeln nicht bestätigt sind.
              </p>
            </section>
          );
        })}
      </Karte>
      <Karte titel="Alle Stempelereignisse (roh, unverändert)">
        <ul className="np-protokoll">
          {daten.ereignisse
            .slice()
            .reverse()
            .slice(0, 60)
            .map((e) => (
              <li key={e.id}>
                {zeitpunktText(e.zeit)} · {name(e.person_id)} · {STEMPEL_TEXT[e.art]}
              </li>
            ))}
        </ul>
      </Karte>
    </div>
  );
}
