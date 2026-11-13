// Personal: Stammdaten, Qualifikationen, Verfügbarkeit, Abwesenheit, Wünsche.
import { useState } from "react";
import {
  ABW_STATUS_TEXT,
  TYP_TEXT,
  VERF_TEXT,
  WUNSCH_STATUS_TEXT,
  WUNSCH_TYP_TEXT,
  datumKurz,
  type Abwesenheit,
  type Person,
  type Quali,
  type Verfuegbarkeit,
} from "../../lib/np/typen";
import { Bestaetigen, Chip, Feld, Karte, Knopf, Laden, Leer, Reiter, darf, useApp } from "./ui";

type Tab = "personen" | "verfuegbarkeit" | "abwesenheit" | "wuensche";

export function PersonalAnsicht() {
  const { plan, konto } = useApp();
  const [tab, setTab] = useState<Tab>(darf(konto, "dispo") ? "personen" : "abwesenheit");
  if (!plan) return <Laden />;
  const offeneWuensche = plan.wuensche.filter((w) => w.status === "offen").length;
  const offeneAbw = plan.abwesenheiten.filter((a) => a.status === "beantragt").length;
  return (
    <div className="np-view">
      <Reiter
        label="Bereiche Personal"
        aktiv={tab}
        onWahl={setTab}
        liste={[
          { id: "personen", text: "Personen und Qualifikationen" },
          { id: "verfuegbarkeit", text: "Verfügbarkeit" },
          { id: "abwesenheit", text: "Abwesenheiten", zahl: offeneAbw },
          { id: "wuensche", text: "Wünsche", zahl: offeneWuensche },
        ]}
      />
      {tab === "personen" ? <Personen /> : null}
      {tab === "verfuegbarkeit" ? <Verfuegbarkeiten /> : null}
      {tab === "abwesenheit" ? <Abwesenheiten /> : null}
      {tab === "wuensche" ? <Wuensche /> : null}
    </div>
  );
}

function PersonFormular({ alt, onFertig }: { alt: Person | null; onFertig: () => void }) {
  const { ausfuehren } = useApp();
  const [w, setW] = useState<Omit<Person, "id"> & { id?: string }>(
    alt ?? { name: "", kuerzel: "", typ: "pflege", bezeichnung: "", aktiv: true, quali: [] },
  );
  const setQ = (i: number, q: Partial<Quali>) => setW({ ...w, quali: w.quali.map((x, j) => (j === i ? { ...x, ...q } : x)) });
  return (
    <form
      className="np-form"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const r = await ausfuehren("personSpeichern", { person: w }, alt ? "Person gespeichert." : "Person angelegt.");
        if (r) onFertig();
      }}
    >
      <div className="np-form__row">
        <Feld label="Name (fiktiv)">
          <input required value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} maxLength={80} />
        </Feld>
        <Feld label="Kürzel">
          <input required value={w.kuerzel} onChange={(e) => setW({ ...w, kuerzel: e.target.value })} maxLength={8} />
        </Feld>
        <Feld label="Berufsgruppe">
          <select value={w.typ} onChange={(e) => setW({ ...w, typ: e.target.value as Person["typ"] })}>
            {Object.entries(TYP_TEXT).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </Feld>
      </div>
      <Feld label="Bezeichnung" breit>
        <input value={w.bezeichnung} onChange={(e) => setW({ ...w, bezeichnung: e.target.value })} maxLength={80} />
      </Feld>
      <fieldset className="np-fieldset">
        <legend>Qualifikationen</legend>
        <p className="np-muted">Fehlend, abgelaufen und unbekannt werden unterschieden. Unbekannt gilt nie als erfüllt.</p>
        {w.quali.map((q, i) => (
          <div key={i} className="np-abschnitt">
            <input aria-label="Qualifikation" value={q.code} onChange={(e) => setQ(i, { code: e.target.value })} />
            <select aria-label="Status" value={q.status} onChange={(e) => setQ(i, { status: e.target.value as Quali["status"] })}>
              <option value="bestaetigt">Bestätigt</option>
              <option value="abgelaufen">Abgelaufen</option>
              <option value="unbekannt">Unbekannt</option>
            </select>
            <input aria-label="Gültig bis" type="date" value={q.bis ?? ""} onChange={(e) => setQ(i, { bis: e.target.value || null })} />
            <Knopf art="leise" onClick={() => setW({ ...w, quali: w.quali.filter((_, j) => j !== i) })}>
              Entfernen
            </Knopf>
          </div>
        ))}
        <Knopf art="leise" onClick={() => setW({ ...w, quali: [...w.quali, { code: "", status: "unbekannt", bis: null }] })}>
          Qualifikation hinzufügen
        </Knopf>
      </fieldset>
      <label className="np-check">
        <input type="checkbox" checked={w.aktiv} onChange={(e) => setW({ ...w, aktiv: e.target.checked })} />
        Aktiv (Deaktivieren erhält alle bisherigen Einsätze)
      </label>
      <div className="np-form__actions">
        <Knopf art="haupt" type="submit">
          Speichern
        </Knopf>
        <Knopf art="leise" onClick={onFertig}>
          Abbrechen
        </Knopf>
      </div>
    </form>
  );
}

function Personen() {
  const { plan, konto } = useApp();
  const [bearbeite, setBearbeite] = useState<Person | "neu" | null>(null);
  if (!plan) return null;
  const darfAendern = darf(konto, "dispo", "personal");
  return (
    <Karte titel="Personen" aktionen={darfAendern ? <Knopf art="haupt" onClick={() => setBearbeite("neu")}>Person anlegen</Knopf> : null}>
      {bearbeite ? <PersonFormular alt={bearbeite === "neu" ? null : bearbeite} onFertig={() => setBearbeite(null)} /> : null}
      <table className="np-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Kürzel</th>
            <th>Berufsgruppe</th>
            <th>Qualifikationen</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {plan.personen.map((p) => (
            <tr key={p.id}>
              <td>
                {p.name}
                <span className="np-facts__sub">{p.bezeichnung}</span>
              </td>
              <td>{p.kuerzel}</td>
              <td>{TYP_TEXT[p.typ]}</td>
              <td>
                {p.quali.length
                  ? p.quali.map((q, i) => (
                      <div key={i}>
                        {q.code}: {q.status === "bestaetigt" ? "bestätigt" : q.status === "abgelaufen" ? "abgelaufen" : "unbekannt"}
                        {q.bis ? ` bis ${datumKurz(q.bis)}` : ""}
                      </div>
                    ))
                  : "Keine erfasst"}
              </td>
              <td>{p.aktiv ? <Chip ton="ok">Aktiv</Chip> : <Chip ton="neutral">Deaktiviert</Chip>}</td>
              <td>{darfAendern ? <Knopf art="leise" onClick={() => setBearbeite(p)}>Bearbeiten</Knopf> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Karte>
  );
}

function Verfuegbarkeiten() {
  const { plan, konto, ausfuehren } = useApp();
  const [w, setW] = useState<Omit<Verfuegbarkeit, "id" | "quelle">>({ person_id: "", datum: "2026-11-24", start: null, ende: null, art: "verfuegbar", notiz: "" });
  if (!plan) return null;
  const name = (id: string) => plan.personen.find((p) => p.id === id)?.name ?? id;
  return (
    <Karte titel="Verfügbarkeit">
      <p className="np-muted">Verfügbar heißt nicht eingeteilt: Eine Meldung erzeugt keinen Dienst. Teilverfügbarkeit wirkt nur auf ihren Zeitraum.</p>
      {darf(konto, "dispo") ? (
        <form
          className="np-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            await ausfuehren("verfuegbarkeitSpeichern", { verfuegbarkeit: w }, "Verfügbarkeit erfasst.");
          }}
        >
          <div className="np-form__row">
            <Feld label="Person">
              <select required value={w.person_id} onChange={(e) => setW({ ...w, person_id: e.target.value })}>
                <option value="">Bitte wählen</option>
                {plan.personen.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Feld>
            <Feld label="Datum">
              <input type="date" required value={w.datum} onChange={(e) => setW({ ...w, datum: e.target.value })} />
            </Feld>
            <Feld label="Art">
              <select value={w.art} onChange={(e) => setW({ ...w, art: e.target.value as Verfuegbarkeit["art"] })}>
                {Object.entries(VERF_TEXT).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </Feld>
            <Feld label="Von (optional)">
              <input type="time" value={w.start ?? ""} onChange={(e) => setW({ ...w, start: e.target.value || null })} />
            </Feld>
            <Feld label="Bis (optional)">
              <input type="time" value={w.ende ?? ""} onChange={(e) => setW({ ...w, ende: e.target.value || null })} />
            </Feld>
          </div>
          <Feld label="Notiz" breit>
            <input value={w.notiz} onChange={(e) => setW({ ...w, notiz: e.target.value })} maxLength={200} />
          </Feld>
          <div className="np-form__actions">
            <Knopf art="haupt" type="submit">
              Erfassen
            </Knopf>
          </div>
        </form>
      ) : null}
      {plan.verfuegbarkeiten.length ? (
        <table className="np-table">
          <thead>
            <tr>
              <th>Datum</th>
              <th>Person</th>
              <th>Art</th>
              <th>Zeit</th>
              <th>Quelle</th>
              <th>Notiz</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {plan.verfuegbarkeiten.map((v) => (
              <tr key={v.id}>
                <td>{datumKurz(v.datum)}</td>
                <td>{name(v.person_id)}</td>
                <td>{VERF_TEXT[v.art]}</td>
                <td>{v.start ? `${v.start} bis ${v.ende ?? "offen"}` : "ganzer Tag"}</td>
                <td>{v.quelle}</td>
                <td>{v.notiz}</td>
                <td>{darf(konto, "dispo") ? <Bestaetigen art="leise" text="Entfernen" frage="Entfernen?" onJa={() => void ausfuehren("verfuegbarkeitEntfernen", { id: v.id }, "Entfernt.")} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Leer>Keine Verfügbarkeiten erfasst.</Leer>
      )}
    </Karte>
  );
}

function Abwesenheiten() {
  const { plan, konto, ausfuehren } = useApp();
  const mitGrund = darf(konto, "personal");
  const [w, setW] = useState<Omit<Abwesenheit, "id">>({ person_id: "", von: "2026-11-25", bis: "2026-11-25", status: "bestaetigt", grund: "" });
  if (!plan) return null;
  const name = (id: string) => plan.personen.find((p) => p.id === id)?.name ?? id;
  return (
    <Karte titel="Abwesenheiten">
      <p className="np-muted">
        Im Plan erscheint nur „nicht verfügbar“. Den Grund sehen nur die Personalverwaltung und die betroffene Person. {mitGrund ? "Ihr Konto darf Gründe sehen." : "Ihr Konto sieht keine Gründe."}
      </p>
      <form
        className="np-form"
        onSubmit={async (ev) => {
          ev.preventDefault();
          await ausfuehren("abwesenheitSpeichern", { abwesenheit: w }, "Abwesenheit erfasst.");
        }}
      >
        <div className="np-form__row">
          <Feld label="Person">
            <select required value={w.person_id} onChange={(e) => setW({ ...w, person_id: e.target.value })}>
              <option value="">Bitte wählen</option>
              {plan.personen.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Feld>
          <Feld label="Von">
            <input type="date" required value={w.von} onChange={(e) => setW({ ...w, von: e.target.value })} />
          </Feld>
          <Feld label="Bis">
            <input type="date" required value={w.bis} onChange={(e) => setW({ ...w, bis: e.target.value })} />
          </Feld>
          <Feld label="Status">
            <select value={w.status} onChange={(e) => setW({ ...w, status: e.target.value as Abwesenheit["status"] })}>
              <option value="bestaetigt">Bestätigt</option>
              <option value="beantragt">Beantragt</option>
            </select>
          </Feld>
        </div>
        {mitGrund ? (
          <Feld label="Grund (vertraulich)" breit>
            <input value={w.grund ?? ""} onChange={(e) => setW({ ...w, grund: e.target.value })} maxLength={200} />
          </Feld>
        ) : null}
        <div className="np-form__actions">
          <Knopf art="haupt" type="submit">
            Erfassen
          </Knopf>
        </div>
      </form>
      {plan.abwesenheiten.length ? (
        <table className="np-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Zeitraum</th>
              <th>Status</th>
              {mitGrund ? <th>Grund</th> : null}
              <th />
            </tr>
          </thead>
          <tbody>
            {plan.abwesenheiten.map((a) => (
              <tr key={a.id}>
                <td>{name(a.person_id)}</td>
                <td>
                  {datumKurz(a.von)} bis {datumKurz(a.bis)}
                </td>
                <td>
                  <Chip ton={a.status === "bestaetigt" ? "warn" : a.status === "abgelehnt" ? "neutral" : "info"}>{ABW_STATUS_TEXT[a.status]}</Chip>
                </td>
                {mitGrund ? <td>{a.grund || "nicht angegeben"}</td> : null}
                <td>
                  {a.status === "beantragt" ? (
                    <span className="np-form__actions">
                      <Knopf onClick={() => void ausfuehren("abwesenheitEntscheiden", { id: a.id, status: "bestaetigt" }, "Abwesenheit bestätigt.")}>Bestätigen</Knopf>
                      <Knopf art="leise" onClick={() => void ausfuehren("abwesenheitEntscheiden", { id: a.id, status: "abgelehnt" }, "Abwesenheit abgelehnt.")}>
                        Ablehnen
                      </Knopf>
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Leer>Keine Abwesenheiten.</Leer>
      )}
    </Karte>
  );
}

function Wuensche() {
  const { plan, konto, ausfuehren } = useApp();
  const [antworten, setAntworten] = useState<Record<string, string>>({});
  if (!plan) return null;
  const name = (id: string) => plan.personen.find((p) => p.id === id)?.name ?? id;
  return (
    <Karte titel="Wünsche">
      <p className="np-muted">Ein Wunsch ist kein Verbot und ändert keine Zuweisung. Er bleibt bis zur Entscheidung als Wunsch sichtbar.</p>
      {plan.wuensche.length ? (
        <ul className="np-karten-liste">
          {plan.wuensche.map((w) => (
            <li key={w.id}>
              <p>
                <strong>{name(w.person_id)}</strong> · {WUNSCH_TYP_TEXT[w.typ]} · {datumKurz(w.datum)}
                {w.standort_id ? ` · ${plan.standorte.find((s) => s.id === w.standort_id)?.name}` : ""} ·{" "}
                <Chip ton={w.status === "genehmigt" ? "ok" : w.status === "abgelehnt" ? "gap" : "info"}>{WUNSCH_STATUS_TEXT[w.status]}</Chip>
              </p>
              {w.text ? <p>{w.text}</p> : null}
              {w.antwort ? <p className="np-muted">Antwort: {w.antwort}</p> : null}
              {w.status === "offen" && darf(konto, "dispo") ? (
                <div className="np-inline-form">
                  <Feld label="Antwort (optional)" breit>
                    <input value={antworten[w.id] ?? ""} onChange={(e) => setAntworten({ ...antworten, [w.id]: e.target.value })} maxLength={300} />
                  </Feld>
                  <div className="np-form__actions">
                    <Knopf art="haupt" onClick={() => void ausfuehren("wunschEntscheiden", { id: w.id, genehmigen: true, antwort: antworten[w.id] ?? "" }, "Wunsch genehmigt.")}>
                      Genehmigen
                    </Knopf>
                    <Knopf onClick={() => void ausfuehren("wunschEntscheiden", { id: w.id, genehmigen: false, antwort: antworten[w.id] ?? "" }, "Wunsch abgelehnt.")}>Ablehnen</Knopf>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <Leer>Keine Wünsche.</Leer>
      )}
    </Karte>
  );
}
