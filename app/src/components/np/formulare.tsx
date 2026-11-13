// Formulare für Einsatz, OP-Programm und Bedarf. Abbrechen verändert nichts.
import { useMemo, useState, type FormEvent } from "react";
import {
  ENDE_ART_TEXT,
  PROGRAMM_STATUS_TEXT,
  ROLLE_TEXT,
  TAETIGKEIT_TEXT,
  TYP_TEXT,
  einsatzZeitText,
  opTagZeiten,
  pflegeAnfangszeit,
  zeitspanne,
  type Abschnitt,
  type Bedarf,
  type Einsatz,
  type Programm,
} from "../../lib/np/typen";
import type { Befund } from "../../lib/np/pruefungen";
import { Feld, Knopf, useApp, useToast } from "./ui";

type EinsatzWerte = Omit<Einsatz, "version" | "geaendert" | "quelle" | "import_lauf" | "id"> & { id?: string; version?: number };

export function EinsatzFormular({
  vorgabe,
  alt,
  onFertig,
  onAbbrechen,
}: {
  vorgabe: Partial<Einsatz>;
  alt: Einsatz | null;
  onFertig: (e: Einsatz) => void;
  onAbbrechen: () => void;
}) {
  const { plan, ausfuehren } = useApp();
  const toast = useToast();
  const start: EinsatzWerte = {
    person_id: "",
    bedarf_id: null,
    datum: "2026-11-17",
    standort_id: plan?.standorte[0]?.id ?? "",
    saal_id: null,
    taetigkeit: "op",
    start: "07:30",
    ende: "14:00",
    ende_art: "fest",
    ende_datum: null,
    status: "geplant",
    pruefen_grund: "",
    einarbeitung: false,
    betreuer_id: null,
    abschnitte: [],
    notiz: "",
    ...vorgabe,
    ...(alt ?? {}),
  };
  const [w, setW] = useState<EinsatzWerte>(start);
  const [speichert, setSpeichert] = useState(false);
  const set = <K extends keyof EinsatzWerte>(k: K, v: EinsatzWerte[K]) => setW((x) => ({ ...x, [k]: v }));
  const saele = useMemo(() => plan?.saele.filter((s) => s.standort_id === w.standort_id) ?? [], [plan, w.standort_id]);
  const bedarfe = useMemo(
    () => plan?.bedarfe.filter((b) => b.datum === w.datum && b.standort_id === w.standort_id && (!w.saal_id || !b.saal_id || b.saal_id === w.saal_id)) ?? [],
    [plan, w.datum, w.standort_id, w.saal_id],
  );
  if (!plan) return null;
  const personen = plan.personen.filter((p) => p.aktiv || p.id === w.person_id);

  const berechneStandardzeiten = (personId: string, saalId: string | null, tag: string) => {
    const p = plan.personen.find((x) => x.id === personId);
    const { op_start, op_ende } = opTagZeiten(plan, saalId, tag);
    const st = p?.typ === "arzt" ? (op_start ?? "07:30") : pflegeAnfangszeit(plan, saalId, tag);
    return {
      start: st,
      ende: op_ende && op_ende > st ? op_ende : null,
      ende_art: (op_ende && op_ende > st ? "fest" : "offen_bis_op_ende") as Einsatz["ende_art"],
    };
  };

  const absenden = async (ev: FormEvent) => {
    ev.preventDefault();
    setSpeichert(true);
    const r = await ausfuehren<{ einsatz: Einsatz; befunde: Befund[] }>(
      "einsatzSpeichern",
      { einsatz: { ...w, id: alt?.id, version: alt?.version, ende: w.ende_art === "fest" ? w.ende : null } },
    );
    setSpeichert(false);
    if (r) {
      const hinweise = r.befunde.map((b) => b.text);
      toast(hinweise.length ? "info" : "ok", hinweise.length ? "Gespeichert. Bitte beachten:" : "Einsatz gespeichert.", hinweise);
      onFertig(r.einsatz);
    }
  };

  const abschnitt = (i: number, k: keyof Abschnitt, v: string | null) =>
    set(
      "abschnitte",
      w.abschnitte.map((a, j) => (j === i ? { ...a, [k]: v } : a)),
    );

  return (
    <form className="np-form" onSubmit={absenden}>
      {!alt && plan.vorlagen.length ? (
        <Feld label="Vorlage (optional)" hinweis="Kopiert nur Tätigkeit und Zeiten. Spätere Änderungen der Vorlage ändern diesen Dienst nicht.">
          <select
            defaultValue=""
            onChange={(e) => {
              const v = plan.vorlagen.find((x) => x.id === e.target.value);
              if (v) setW((x) => ({ ...x, taetigkeit: v.taetigkeit, start: v.start, ende: v.ende, ende_art: v.ende_art }));
            }}
          >
            <option value="">Keine Vorlage</option>
            {plan.vorlagen.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({TAETIGKEIT_TEXT[v.taetigkeit]}, {zeitspanne(v.start, v.ende)})
              </option>
            ))}
          </select>
        </Feld>
      ) : null}
      <Feld label="Person">
        <select
          required
          value={w.person_id}
          onChange={(e) => {
            const pid = e.target.value;
            setW((x) => (!alt && x.saal_id ? { ...x, person_id: pid, ...berechneStandardzeiten(pid, x.saal_id, x.datum) } : { ...x, person_id: pid }));
          }}
        >
          <option value="">Bitte wählen</option>
          {personen.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({TYP_TEXT[p.typ]})
            </option>
          ))}
        </select>
      </Feld>
      <div className="np-form__row">
        <Feld label="Datum">
          <input
            type="date"
            required
            value={w.datum}
            onChange={(e) => {
              const neuesDatum = e.target.value;
              setW((x) => {
                if (!x.bedarf_id) return { ...x, datum: neuesDatum };
                const altBd = plan.bedarfe.find((b) => b.id === x.bedarf_id);
                if (altBd?.datum === neuesDatum) return { ...x, datum: neuesDatum };
                const passend = plan.bedarfe.find(
                  (b) => b.datum === neuesDatum && b.standort_id === x.standort_id && b.saal_id === x.saal_id && b.rolle === altBd?.rolle,
                );
                return { ...x, datum: neuesDatum, bedarf_id: passend?.id ?? null };
              });
            }}
          />
        </Feld>
        <Feld label="Tätigkeit">
          <select value={w.taetigkeit} onChange={(e) => set("taetigkeit", e.target.value as Einsatz["taetigkeit"])}>
            {Object.entries(TAETIGKEIT_TEXT).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </Feld>
      </div>
      <div className="np-form__row">
        <Feld label="Standort">
          <select value={w.standort_id} onChange={(e) => setW((x) => ({ ...x, standort_id: e.target.value, saal_id: null, bedarf_id: null }))}>
            {plan.standorte.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Feld>
        <Feld label="Saal oder Bereich (optional)">
          <select
            value={w.saal_id ?? ""}
            onChange={(e) => {
              const sid = e.target.value || null;
              setW((x) => (!alt && sid ? { ...x, saal_id: sid, bedarf_id: null, ...berechneStandardzeiten(x.person_id, sid, x.datum) } : { ...x, saal_id: sid, bedarf_id: null }));
            }}
          >
            <option value="">Kein Saal</option>
            {saele.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Feld>
      </div>
      <Feld label="Bedarf, den dieser Einsatz deckt (optional)" hinweis="Ohne Bedarf zählt der Einsatz zusätzlich und schließt keinen Platz.">
        <select value={w.bedarf_id ?? ""} onChange={(e) => set("bedarf_id", e.target.value || null)}>
          <option value="">Ohne Bedarfszuordnung</option>
          {bedarfe.map((b) => {
            const belegt = plan.einsaetze.filter((e) => e.bedarf_id === b.id && e.id !== alt?.id).length;
            const saal = plan.saele.find((s) => s.id === b.saal_id)?.name ?? "Standort";
            return (
              <option key={b.id} value={b.id}>
                {ROLLE_TEXT[b.rolle]}, {saal}, {zeitspanne(b.start, b.ende)} ({belegt} von {b.anzahl} belegt)
              </option>
            );
          })}
        </select>
      </Feld>
      <div className="np-form__row">
        <Feld label="Beginn">
          <input type="time" required value={w.start} onChange={(e) => set("start", e.target.value)} />
        </Feld>
        <Feld label="Ende">
          <select value={w.ende_art} onChange={(e) => set("ende_art", e.target.value as Einsatz["ende_art"])}>
            {Object.entries(ENDE_ART_TEXT).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </Feld>
        {w.ende_art === "fest" ? (
          <Feld label="Endzeit">
            <input type="time" required value={w.ende ?? ""} onChange={(e) => set("ende", e.target.value)} />
          </Feld>
        ) : null}
        {w.saal_id ? (
          <Knopf art="leise" onClick={() => setW((x) => ({ ...x, ...berechneStandardzeiten(x.person_id, x.saal_id, x.datum) }))}>
            Anfangszeit & OP-Tag-Ende übernehmen
          </Knopf>
        ) : null}
      </div>
      {w.ende_art === "fest" ? (
        <Feld label="Enddatum bei Nachtarbeit (optional)" hinweis="Nur angeben, wenn der Dienst nach Mitternacht endet.">
          <input type="date" value={w.ende_datum ?? ""} onChange={(e) => set("ende_datum", e.target.value || null)} />
        </Feld>
      ) : (
        <p className="np-muted">Das Ende bleibt offen. Es wird keine Endzeit angenommen.</p>
      )}
      <div className="np-form__row">
        <Feld label="Status">
          <select value={w.status} onChange={(e) => set("status", e.target.value as Einsatz["status"])}>
            <option value="geplant">Geplant</option>
            <option value="pruefen">Zu prüfen</option>
            <option value="ungeklaert">Ungeklärt (z. B. Teilnahme offen)</option>
          </select>
        </Feld>
        {w.status === "pruefen" ? (
          <Feld label="Prüfgrund">
            <input value={w.pruefen_grund} onChange={(e) => set("pruefen_grund", e.target.value)} maxLength={300} />
          </Feld>
        ) : null}
      </div>
      <div className="np-form__row">
        <label className="np-check">
          <input type="checkbox" checked={w.einarbeitung} onChange={(e) => set("einarbeitung", e.target.checked)} />
          In Einarbeitung (Anrechnung auf die Besetzung nach Regel)
        </label>
        {w.einarbeitung ? (
          <Feld label="Betreut durch">
            <select value={w.betreuer_id ?? ""} onChange={(e) => set("betreuer_id", e.target.value || null)}>
              <option value="">Noch offen</option>
              {plan.personen
                .filter((p) => p.id !== w.person_id && p.aktiv)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </Feld>
        ) : null}
      </div>
      <fieldset className="np-fieldset">
        <legend>Abschnitte (geteilter Dienst, optional)</legend>
        <p className="np-muted">Abschnitte gehören zum selben Dienst und zählen nicht doppelt als Arbeitszeit.</p>
        {w.abschnitte.map((a, i) => (
          <div key={i} className="np-abschnitt">
            <select aria-label={`Standort Abschnitt ${i + 1}`} value={a.standort_id} onChange={(e) => abschnitt(i, "standort_id", e.target.value)}>
              {plan.standorte.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select aria-label={`Saal Abschnitt ${i + 1}`} value={a.saal_id ?? ""} onChange={(e) => abschnitt(i, "saal_id", e.target.value || null)}>
              <option value="">Kein Saal</option>
              {plan.saele
                .filter((s) => s.standort_id === a.standort_id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
            <input aria-label={`Beginn Abschnitt ${i + 1}`} type="time" value={a.start} onChange={(e) => abschnitt(i, "start", e.target.value)} />
            <input aria-label={`Ende Abschnitt ${i + 1}`} type="time" value={a.ende ?? ""} onChange={(e) => abschnitt(i, "ende", e.target.value || null)} />
            <select aria-label={`Tätigkeit Abschnitt ${i + 1}`} value={a.taetigkeit} onChange={(e) => abschnitt(i, "taetigkeit", e.target.value)}>
              {Object.entries(TAETIGKEIT_TEXT).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
            <Knopf art="leise" onClick={() => set("abschnitte", w.abschnitte.filter((_, j) => j !== i))}>
              Entfernen
            </Knopf>
          </div>
        ))}
        <Knopf
          art="leise"
          onClick={() =>
            set("abschnitte", [
              ...w.abschnitte,
              { standort_id: w.standort_id, saal_id: w.saal_id, start: w.start, ende: w.ende, taetigkeit: w.taetigkeit },
            ])
          }
        >
          Abschnitt hinzufügen
        </Knopf>
      </fieldset>
      <Feld label="Notiz (optional)" breit>
        <input value={w.notiz} onChange={(e) => set("notiz", e.target.value)} maxLength={300} />
      </Feld>
      <div className="np-form__actions">
        <Knopf art="haupt" type="submit" disabled={speichert}>
          {speichert ? "Wird gespeichert …" : alt ? "Änderung speichern" : "Einsatz anlegen"}
        </Knopf>
        <Knopf art="leise" onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
      </div>
      {alt ? <p className="np-muted">Bearbeitet wird Version {alt.version}. Hat jemand anderes inzwischen gespeichert, wird nichts überschrieben.</p> : null}
    </form>
  );
}

export function ProgrammFormular({
  alt,
  vorgabe,
  onFertig,
  onAbbrechen,
}: {
  alt: Programm | null;
  vorgabe?: Partial<Programm>;
  onFertig: () => void;
  onAbbrechen: () => void;
}) {
  const { plan, ausfuehren } = useApp();
  const [w, setW] = useState({
    datum: "2026-11-17",
    standort_id: plan?.standorte[0]?.id ?? "",
    saal_id: null as string | null,
    art: "einzeltermin" as Programm["art"],
    op_start: "08:00" as string | null,
    op_ende: "14:00" as string | null,
    status: "angefragt" as Programm["status"],
    meldung: "",
    ...vorgabe,
    ...(alt ?? {}),
  });
  const [grund, setGrund] = useState(true);
  if (!plan) return null;
  const set = <K extends keyof typeof w>(k: K, v: (typeof w)[K]) => setW((x) => ({ ...x, [k]: v }));
  const absenden = async (ev: FormEvent) => {
    ev.preventDefault();
    const r = await ausfuehren("programmSpeichern", { programm: { ...w, id: alt?.id, version: alt?.version }, mitGrundbedarf: !alt && grund }, alt ? "Programm gespeichert." : "Programm angelegt.");
    if (r) onFertig();
  };
  return (
    <form className="np-form" onSubmit={absenden}>
      <div className="np-form__row">
        <Feld label="Datum">
          <input type="date" required value={w.datum} onChange={(e) => set("datum", e.target.value)} />
        </Feld>
        <Feld label="Art">
          <select value={w.art} onChange={(e) => set("art", e.target.value as Programm["art"])}>
            <option value="wiederkehrend">Wiederkehrend</option>
            <option value="einzeltermin">Einzeltermin</option>
          </select>
        </Feld>
      </div>
      <div className="np-form__row">
        <Feld label="Standort">
          <select value={w.standort_id} onChange={(e) => setW((x) => ({ ...x, standort_id: e.target.value, saal_id: null }))}>
            {plan.standorte.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Feld>
        <Feld label="Saal">
          <select value={w.saal_id ?? ""} onChange={(e) => set("saal_id", e.target.value || null)}>
            <option value="">Kein Saal</option>
            {plan.saele
              .filter((s) => s.standort_id === w.standort_id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </Feld>
      </div>
      <div className="np-form__row">
        <Feld label="OP-Beginn">
          <input type="time" value={w.op_start ?? ""} onChange={(e) => set("op_start", e.target.value || null)} />
        </Feld>
        <Feld label="OP-Ende (leer = offen)">
          <input type="time" value={w.op_ende ?? ""} onChange={(e) => set("op_ende", e.target.value || null)} />
        </Feld>
        <Feld label="Programmstatus">
          <select value={w.status === "abgesagt" ? "bestaetigt" : w.status} onChange={(e) => set("status", e.target.value as Programm["status"])}>
            {(["ungeklaert", "angefragt", "bestaetigt"] as const).map((s) => (
              <option key={s} value={s}>
                {PROGRAMM_STATUS_TEXT[s]}
              </option>
            ))}
          </select>
        </Feld>
      </div>
      <Feld label="Meldung (wer, wann, wie gemeldet; optional)" breit>
        <input value={w.meldung} onChange={(e) => set("meldung", e.target.value)} maxLength={300} />
      </Feld>
      {!alt ? (
        <label className="np-check">
          <input type="checkbox" checked={grund} onChange={(e) => setGrund(e.target.checked)} />
          Grundbesetzung anlegen: ein Arztplatz und ein Pflegeplatz (bestätigte Regel), Abdeckung zunächst gleich OP-Zeit
        </label>
      ) : (
        <p className="np-muted">Wird die OP-Zeit geändert, bleiben persönliche Dienstzeiten erhalten. Betroffene Einsätze werden zur Prüfung markiert.</p>
      )}
      <div className="np-form__actions">
        <Knopf art="haupt" type="submit">
          {alt ? "Programm speichern" : "Programm anlegen"}
        </Knopf>
        <Knopf art="leise" onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
      </div>
    </form>
  );
}

export function BedarfFormular({
  alt,
  vorgabe,
  onFertig,
  onAbbrechen,
}: {
  alt: Bedarf | null;
  vorgabe: Partial<Bedarf>;
  onFertig: () => void;
  onAbbrechen: () => void;
}) {
  const { plan, ausfuehren } = useApp();
  const [w, setW] = useState({
    datum: "2026-11-17",
    standort_id: plan?.standorte[0]?.id ?? "",
    saal_id: null as string | null,
    programm_id: null as string | null,
    rolle: "pflege" as Bedarf["rolle"],
    anzahl: 1,
    start: "08:00",
    ende: "14:00" as string | null,
    quali: "",
    beschreibung: "",
    ...vorgabe,
    ...(alt ?? {}),
  });
  if (!plan) return null;
  const set = <K extends keyof typeof w>(k: K, v: (typeof w)[K]) => setW((x) => ({ ...x, [k]: v }));
  const absenden = async (ev: FormEvent) => {
    ev.preventDefault();
    const r = await ausfuehren("bedarfSpeichern", { bedarf: { ...w, id: alt?.id, version: alt?.version } }, alt ? "Bedarf gespeichert." : "Bedarf angelegt.");
    if (r) onFertig();
  };
  return (
    <form className="np-form" onSubmit={absenden}>
      <div className="np-form__row">
        <Feld label="Rolle">
          <select value={w.rolle} onChange={(e) => set("rolle", e.target.value as Bedarf["rolle"])}>
            {Object.entries(ROLLE_TEXT).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </Feld>
        <Feld label="Benötigte Anzahl">
          <input type="number" min={1} max={10} required value={w.anzahl} onChange={(e) => set("anzahl", Number(e.target.value))} />
        </Feld>
      </div>
      <div className="np-form__row">
        <Feld label="Abdeckung ab">
          <input type="time" required value={w.start} onChange={(e) => set("start", e.target.value)} />
        </Feld>
        <Feld label="Abdeckung bis (leer = offen)">
          <input type="time" value={w.ende ?? ""} onChange={(e) => set("ende", e.target.value || null)} />
        </Feld>
      </div>
      {!alt && !vorgabe.saal_id ? (
        <div className="np-form__row">
          <Feld label="Datum">
            <input type="date" value={w.datum} onChange={(e) => set("datum", e.target.value)} />
          </Feld>
          <Feld label="Standort">
            <select value={w.standort_id} onChange={(e) => setW((x) => ({ ...x, standort_id: e.target.value, saal_id: null }))}>
              {plan.standorte.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Feld>
          <Feld label="Saal oder Bereich">
            <select value={w.saal_id ?? ""} onChange={(e) => set("saal_id", e.target.value || null)}>
              <option value="">Kein Saal</option>
              {plan.saele
                .filter((s) => s.standort_id === w.standort_id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Feld>
        </div>
      ) : null}
      <Feld label="Erforderliche Qualifikation (optional)" hinweis="Nur angeben, wenn fachlich bestätigt. Unbekannt gilt nicht als erfüllt.">
        <input value={w.quali} onChange={(e) => set("quali", e.target.value)} maxLength={80} />
      </Feld>
      <Feld label="Beschreibung (optional)" breit>
        <input value={w.beschreibung} onChange={(e) => set("beschreibung", e.target.value)} maxLength={200} />
      </Feld>
      <div className="np-form__actions">
        <Knopf art="haupt" type="submit">
          {alt ? "Bedarf speichern" : "Bedarf anlegen"}
        </Knopf>
        <Knopf art="leise" onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
      </div>
    </form>
  );
}

export function einsatzKurz(e: Einsatz): string {
  return einsatzZeitText(e);
}
